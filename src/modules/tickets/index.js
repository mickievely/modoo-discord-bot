import {
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
  SeparatorSpacingSize,
} from 'discord.js';
import { prisma } from '../../database/client.js';
import { getGuildBundle, isModuleEnabled } from '../../services/guild-cache.js';
import { assertSameGuild, isGuildModerator } from '../../utils/permissions.js';
import {
  actionRow,
  button,
  container,
  separator,
  stringSelect,
  text,
  v2Payload,
} from '../../bot/components/v2.js';

export const moduleKey = 'tickets';

export async function buildTicketPanel(guildId) {
  const cats = await prisma.ticketCategory.findMany({
    where: { guildId, enabled: true },
    orderBy: { sortOrder: 'asc' },
  });

  const panel = await prisma.ticketPanel.findFirst({ where: { guildId } });
  const title = panel?.title ?? '티켓 생성';
  const description = panel?.description ?? '카테고리를 선택한 뒤 티켓을 생성하세요.';

  const box = container(0x5865f2)
    .addTextDisplayComponents(text(`## ${title}`), text(description))
    .addSeparatorComponents(separator(SeparatorSpacingSize.Small));

  if (cats.length === 0) {
    box.addTextDisplayComponents(text('설정된 티켓 카테고리가 없습니다. 대시보드에서 추가하세요.'));
    return v2Payload([box]);
  }

  box.addActionRowComponents(
    actionRow(
      stringSelect({
        customId: `ticket:select:${guildId}`,
        placeholder: '티켓 카테고리 선택',
        options: cats.slice(0, 25).map((c) => ({
          label: c.name.slice(0, 100),
          description: (c.description ?? '티켓 생성').slice(0, 100),
          value: c.id,
          emoji: c.emoji || undefined,
        })),
      }),
    ),
  );

  return v2Payload([box]);
}

async function createTicketChannel(interaction, category) {
  const guild = interaction.guild;
  const guildId = guild.id;
  assertSameGuild(category.guildId, guildId);

  const openCount = await prisma.ticket.count({
    where: {
      guildId,
      openerId: interaction.user.id,
      status: 'open',
      categoryId: category.id,
    },
  });

  if (openCount >= category.maxPerUser) {
    return interaction.reply({
      content: `이 카테고리에서는 최대 ${category.maxPerUser}개의 티켓만 열 수 있습니다.`,
      ephemeral: true,
    });
  }

  const overwrites = [
    {
      id: guild.id,
      deny: [PermissionFlagsBits.ViewChannel],
    },
    {
      id: interaction.user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
      ],
    },
    {
      id: interaction.client.user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ManageMessages,
      ],
    },
  ];

  for (const roleId of category.supportRoleIds) {
    overwrites.push({
      id: roleId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
      ],
    });
  }

  const channel = await guild.channels.create({
    name: `ticket-${interaction.user.username}`.slice(0, 90).toLowerCase().replace(/[^a-z0-9\-]/g, '-'),
    type: ChannelType.GuildText,
    parent: category.categoryChannelId || undefined,
    permissionOverwrites: overwrites,
    topic: `ticket:${interaction.user.id}`,
  });

  const ticket = await prisma.ticket.create({
    data: {
      guildId,
      categoryId: category.id,
      channelId: channel.id,
      openerId: interaction.user.id,
      status: 'open',
    },
  });

  const controls = container(0x57f287)
    .addTextDisplayComponents(
      text(`## 티켓이 생성되었습니다`),
      text(`작성자: <@${interaction.user.id}>\n카테고리: **${category.name}**\n티켓 ID: \`${ticket.id}\``),
    )
    .addSeparatorComponents(separator())
    .addActionRowComponents(
      actionRow(
        button({ customId: `ticket:claim:${ticket.id}`, label: '담당하기', style: ButtonStyle.Primary }),
        button({ customId: `ticket:close:${ticket.id}`, label: '닫기', style: ButtonStyle.Secondary }),
        button({ customId: `ticket:delete:${ticket.id}`, label: '삭제', style: ButtonStyle.Danger }),
      ),
    );

  await channel.send(v2Payload([controls]));

  const logs = await prisma.logSettings.findUnique({ where: { guildId } });
  if (logs?.ticketEvents && logs.channelId) {
    const logChannel = await guild.channels.fetch(logs.channelId).catch(() => null);
    if (logChannel?.isTextBased()) {
      await logChannel.send(
        v2Payload([
          container(0x5865f2).addTextDisplayComponents(
            text('## 티켓 생성'),
            text(`채널: <#${channel.id}>\n유저: <@${interaction.user.id}>\n카테고리: ${category.name}`),
          ),
        ]),
      );
    }
  }

  return interaction.reply({
    content: `티켓이 생성되었습니다: <#${channel.id}>`,
    ephemeral: true,
  });
}

async function closeTicket(interaction, ticket, reopen = false) {
  assertSameGuild(ticket.guildId, interaction.guildId);
  const member = interaction.member;
  const canManage =
    ticket.openerId === interaction.user.id || (await isGuildModerator(member));

  if (!canManage) {
    return interaction.reply({ content: '권한이 없습니다.', ephemeral: true });
  }

  if (reopen) {
    await prisma.ticket.update({
      where: { id: ticket.id },
      data: { status: 'open', closedAt: null, closeReason: null },
    });
    await interaction.channel?.permissionOverwrites?.edit(ticket.openerId, {
      ViewChannel: true,
      SendMessages: true,
    }).catch(() => null);
    return interaction.reply({ content: '티켓을 다시 열었습니다.', ephemeral: true });
  }

  const reason = interaction.fields?.getTextInputValue?.('reason') ?? '사유 없음';

  await prisma.ticket.update({
    where: { id: ticket.id },
    data: { status: 'closed', closedAt: new Date(), closeReason: reason },
  });

  await interaction.channel?.permissionOverwrites?.edit(ticket.openerId, {
    SendMessages: false,
  }).catch(() => null);

  const box = container(0xed4245)
    .addTextDisplayComponents(
      text('## 티켓이 닫혔습니다'),
      text(`종료자: <@${interaction.user.id}>\n사유: ${reason}`),
    )
    .addActionRowComponents(
      actionRow(
        button({ customId: `ticket:reopen:${ticket.id}`, label: '다시 열기', style: ButtonStyle.Success }),
        button({ customId: `ticket:delete:${ticket.id}`, label: '삭제', style: ButtonStyle.Danger }),
      ),
    );

  await interaction.reply(v2Payload([box]));
}

export async function handleInteraction(interaction) {
  if (!interaction.guildId) return false;
  const bundle = await getGuildBundle(prisma, interaction.guildId);
  if (!isModuleEnabled(bundle, moduleKey)) {
    if (interaction.isRepliable()) {
      await interaction.reply({ content: '이 서버에서 티켓 기능이 비활성화되어 있습니다.', ephemeral: true });
    }
    return true;
  }

  const id = interaction.customId || '';

  if (interaction.isStringSelectMenu() && id.startsWith('ticket:select:')) {
    const categoryId = interaction.values[0];
    const category = await prisma.ticketCategory.findFirst({
      where: { id: categoryId, guildId: interaction.guildId, enabled: true },
    });
    if (!category) {
      await interaction.reply({ content: '카테고리를 찾을 수 없습니다.', ephemeral: true });
      return true;
    }
    await createTicketChannel(interaction, category);
    return true;
  }

  if (interaction.isButton()) {
    const [, action, ticketId] = id.split(':');
    const ticket = await prisma.ticket.findFirst({
      where: { id: ticketId, guildId: interaction.guildId },
    });
    if (!ticket) {
      await interaction.reply({ content: '티켓을 찾을 수 없습니다.', ephemeral: true });
      return true;
    }

    if (action === 'claim') {
      if (!(await isGuildModerator(interaction.member))) {
        await interaction.reply({ content: '담당자는 관리자만 지정할 수 있습니다.', ephemeral: true });
        return true;
      }
      await prisma.ticket.update({
        where: { id: ticket.id },
        data: { assigneeId: interaction.user.id },
      });
      await interaction.reply({ content: `<@${interaction.user.id}> 님이 담당자로 지정되었습니다.` });
      return true;
    }

    if (action === 'close') {
      await closeTicket(interaction, ticket, false);
      return true;
    }

    if (action === 'reopen') {
      await closeTicket(interaction, ticket, true);
      return true;
    }

    if (action === 'delete') {
      if (!(await isGuildModerator(interaction.member))) {
        await interaction.reply({ content: '삭제 권한이 없습니다.', ephemeral: true });
        return true;
      }
      await prisma.ticket.update({
        where: { id: ticket.id },
        data: { status: 'deleted', deletedAt: new Date() },
      });
      await interaction.reply({ content: '5초 후 채널이 삭제됩니다.', ephemeral: true });
      setTimeout(() => {
        interaction.channel?.delete('ticket deleted').catch(() => null);
      }, 5000);
      return true;
    }
  }

  return false;
}

export async function onMessageCreate(message) {
  if (!message.guild || message.author.bot) return;
  const ticket = await prisma.ticket.findFirst({
    where: { channelId: message.channel.id, guildId: message.guild.id, status: 'open' },
  });
  if (!ticket) return;
  await prisma.ticketMessage.create({
    data: {
      ticketId: ticket.id,
      guildId: message.guild.id,
      authorId: message.author.id,
      content: message.content?.slice(0, 1900) || '[첨부/임베드]',
    },
  });
}
