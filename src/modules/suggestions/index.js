import {
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  SeparatorSpacingSize,
} from 'discord.js';
import { prisma } from '../../database/client.js';
import { getGuildBundle, isModuleEnabled } from '../../services/guild-cache.js';
import { isGuildModerator } from '../../utils/permissions.js';
import {
  actionRow,
  button,
  container,
  separator,
  text,
  v2Payload,
} from '../../bot/components/v2.js';

export const moduleKey = 'suggestions';

export async function buildSuggestionPanel(guildId) {
  const panel = await prisma.suggestionPanel.findUnique({ where: { guildId } });
  const box = container(0xeb459e)
    .addTextDisplayComponents(
      text(`## ${panel?.title ?? '건의하기'}`),
      text(panel?.description ?? '버튼을 눌러 건의를 등록하세요.'),
    )
    .addSeparatorComponents(separator(SeparatorSpacingSize.Small))
    .addActionRowComponents(
      actionRow(
        button({
          customId: `suggest:open:${guildId}`,
          label: '건의 등록',
          style: ButtonStyle.Primary,
        }),
      ),
    );
  return v2Payload([box]);
}

function suggestionCard(suggestion) {
  return container(0xeb459e)
    .addTextDisplayComponents(
      text(`## 건의 #${suggestion.id.slice(-6)}`),
      text(`작성자: <@${suggestion.authorId}>\n상태: **${suggestion.status}**\n\n${suggestion.content}`),
      text(suggestion.adminReply ? `관리자 답변: ${suggestion.adminReply}` : '관리자 답변: (없음)'),
      text(`👍 ${suggestion.upvotes}  ·  👎 ${suggestion.downvotes}`),
    )
    .addActionRowComponents(
      actionRow(
        button({ customId: `suggest:up:${suggestion.id}`, label: '추천', style: ButtonStyle.Success }),
        button({ customId: `suggest:down:${suggestion.id}`, label: '비추천', style: ButtonStyle.Secondary }),
        button({ customId: `suggest:approve:${suggestion.id}`, label: '승인', style: ButtonStyle.Primary }),
        button({ customId: `suggest:reject:${suggestion.id}`, label: '거절', style: ButtonStyle.Danger }),
        button({ customId: `suggest:reply:${suggestion.id}`, label: '답변', style: ButtonStyle.Secondary }),
      ),
    );
}

export async function handleInteraction(interaction) {
  if (!interaction.guildId) return false;
  const id = interaction.customId || '';
  if (!id.startsWith('suggest:')) return false;

  const bundle = await getGuildBundle(prisma, interaction.guildId);
  if (!isModuleEnabled(bundle, moduleKey)) {
    await interaction.reply({ content: '건의 기능이 비활성화되어 있습니다.', ephemeral: true });
    return true;
  }

  if (interaction.isButton() && id.startsWith('suggest:open:')) {
    const modal = new ModalBuilder()
      .setCustomId(`suggest:submit:${interaction.guildId}`)
      .setTitle('건의 등록')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('content')
            .setLabel('건의 내용')
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
            .setMaxLength(1000),
        ),
      );
    await interaction.showModal(modal);
    return true;
  }

  if (interaction.isModalSubmit() && id.startsWith('suggest:submit:')) {
    const content = interaction.fields.getTextInputValue('content');
    const suggestion = await prisma.suggestion.create({
      data: {
        guildId: interaction.guildId,
        authorId: interaction.user.id,
        content,
        status: 'pending',
      },
    });

    const panel = bundle.suggestionPanel;
    const targetId = panel?.reviewChannelId || panel?.channelId;
    if (targetId) {
      const channel = await interaction.guild.channels.fetch(targetId).catch(() => null);
      if (channel?.isTextBased()) {
        const msg = await channel.send(v2Payload([suggestionCard(suggestion)]));
        await prisma.suggestion.update({
          where: { id: suggestion.id },
          data: { messageId: msg.id, channelId: channel.id },
        });
      }
    }

    await interaction.reply({ content: '건의가 등록되었습니다.', ephemeral: true });
    return true;
  }

  if (interaction.isModalSubmit() && id.startsWith('suggest:replymodal:')) {
    if (!(await isGuildModerator(interaction.member))) {
      await interaction.reply({ content: '권한이 없습니다.', ephemeral: true });
      return true;
    }
    const suggestionId = id.split(':')[2];
    const reply = interaction.fields.getTextInputValue('reply');
    const suggestion = await prisma.suggestion.update({
      where: { id: suggestionId },
      data: { adminReply: reply },
    });
    assertGuild(suggestion.guildId, interaction.guildId);
    await refreshSuggestionMessage(interaction.client, suggestion);
    await interaction.reply({ content: '답변을 등록했습니다.', ephemeral: true });
    return true;
  }

  if (interaction.isButton()) {
    const [, action, suggestionId] = id.split(':');
    const suggestion = await prisma.suggestion.findFirst({
      where: { id: suggestionId, guildId: interaction.guildId },
    });
    if (!suggestion) {
      await interaction.reply({ content: '건의를 찾을 수 없습니다.', ephemeral: true });
      return true;
    }

    if (action === 'up' || action === 'down') {
      const value = action === 'up' ? 1 : -1;
      await prisma.$transaction(async (tx) => {
        const prev = await tx.suggestionVote.findUnique({
          where: { suggestionId_userId: { suggestionId, userId: interaction.user.id } },
        });
        if (prev?.value === value) return;
        if (prev) {
          await tx.suggestion.update({
            where: { id: suggestionId },
            data: {
              upvotes: { increment: value === 1 ? 1 : prev.value === 1 ? -1 : 0 },
              downvotes: { increment: value === -1 ? 1 : prev.value === -1 ? -1 : 0 },
            },
          });
          await tx.suggestionVote.update({
            where: { suggestionId_userId: { suggestionId, userId: interaction.user.id } },
            data: { value },
          });
        } else {
          await tx.suggestionVote.create({
            data: { suggestionId, guildId: interaction.guildId, userId: interaction.user.id, value },
          });
          await tx.suggestion.update({
            where: { id: suggestionId },
            data: value === 1 ? { upvotes: { increment: 1 } } : { downvotes: { increment: 1 } },
          });
        }
      });
      const updated = await prisma.suggestion.findUnique({ where: { id: suggestionId } });
      await refreshSuggestionMessage(interaction.client, updated);
      await interaction.reply({ content: '투표가 반영되었습니다.', ephemeral: true });
      return true;
    }

    if (action === 'approve' || action === 'reject') {
      if (!(await isGuildModerator(interaction.member))) {
        await interaction.reply({ content: '권한이 없습니다.', ephemeral: true });
        return true;
      }
      const updated = await prisma.suggestion.update({
        where: { id: suggestionId },
        data: { status: action === 'approve' ? 'approved' : 'rejected' },
      });
      await refreshSuggestionMessage(interaction.client, updated);
      await interaction.reply({ content: `건의를 ${action === 'approve' ? '승인' : '거절'}했습니다.`, ephemeral: true });
      return true;
    }

    if (action === 'reply') {
      if (!(await isGuildModerator(interaction.member))) {
        await interaction.reply({ content: '권한이 없습니다.', ephemeral: true });
        return true;
      }
      const modal = new ModalBuilder()
        .setCustomId(`suggest:replymodal:${suggestionId}`)
        .setTitle('건의 답변')
        .addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('reply')
              .setLabel('답변 내용')
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMaxLength(1000),
          ),
        );
      await interaction.showModal(modal);
      return true;
    }
  }

  return false;
}

function assertGuild(a, b) {
  if (a !== b) throw new Error('GUILD_ISOLATION_VIOLATION');
}

async function refreshSuggestionMessage(client, suggestion) {
  if (!suggestion?.channelId || !suggestion?.messageId) return;
  const channel = await client.channels.fetch(suggestion.channelId).catch(() => null);
  if (!channel?.isTextBased()) return;
  const msg = await channel.messages.fetch(suggestion.messageId).catch(() => null);
  if (!msg) return;
  await msg.edit(v2Payload([suggestionCard(suggestion)]));
}
