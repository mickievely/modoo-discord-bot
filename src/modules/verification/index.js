import { ButtonStyle, SeparatorSpacingSize } from 'discord.js';
import { prisma } from '../../database/client.js';
import { getGuildBundle, isModuleEnabled } from '../../services/guild-cache.js';
import {
  actionRow,
  button,
  container,
  separator,
  text,
  v2Payload,
} from '../../bot/components/v2.js';

export const moduleKey = 'verification';

export async function buildVerificationPanel(guildId) {
  const panel = await prisma.verificationPanel.findUnique({ where: { guildId } });
  const box = container(0x57f287)
    .addTextDisplayComponents(
      text(`## ${panel?.title ?? '서버 인증'}`),
      text(panel?.description ?? '아래 버튼을 눌러 인증을 완료하세요.'),
    )
    .addSeparatorComponents(separator(SeparatorSpacingSize.Small))
    .addActionRowComponents(
      actionRow(
        button({
          customId: `verify:pass:${guildId}`,
          label: panel?.buttonLabel ?? '인증하기',
          style: ButtonStyle.Success,
        }),
      ),
    );

  return v2Payload([box]);
}

export async function handleInteraction(interaction) {
  if (!interaction.guildId || !interaction.isButton()) return false;
  if (!interaction.customId.startsWith('verify:pass:')) return false;

  const bundle = await getGuildBundle(prisma, interaction.guildId);
  if (!isModuleEnabled(bundle, moduleKey)) {
    await interaction.reply({ content: '인증 기능이 비활성화되어 있습니다.', ephemeral: true });
    return true;
  }

  const panel = bundle.verifyPanel;
  if (!panel?.roleId) {
    await interaction.reply({ content: '인증 역할이 설정되지 않았습니다.', ephemeral: true });
    return true;
  }

  const existing = await prisma.verification.findUnique({
    where: {
      guildId_userId: { guildId: interaction.guildId, userId: interaction.user.id },
    },
  });

  if (existing?.success) {
    await interaction.reply({ content: '이미 인증이 완료되었습니다.', ephemeral: true });
    return true;
  }

  if (existing && existing.failCount >= (panel.failLimit || 5)) {
    await interaction.reply({ content: '인증 실패 한도를 초과했습니다. 관리자에게 문의하세요.', ephemeral: true });
    return true;
  }

  try {
    await interaction.member.roles.add(panel.roleId);
    await prisma.verification.upsert({
      where: {
        guildId_userId: { guildId: interaction.guildId, userId: interaction.user.id },
      },
      create: {
        guildId: interaction.guildId,
        userId: interaction.user.id,
        success: true,
        failCount: 0,
      },
      update: { success: true, failCount: 0 },
    });

    const logs = bundle.logs;
    if (logs?.verificationEvents && logs.channelId) {
      const ch = await interaction.guild.channels.fetch(logs.channelId).catch(() => null);
      if (ch?.isTextBased()) {
        await ch.send(
          v2Payload([
            container(0x57f287).addTextDisplayComponents(
              text('## 인증 성공'),
              text(`유저: <@${interaction.user.id}>`),
            ),
          ]),
        );
      }
    }

    await interaction.reply({ content: '인증이 완료되었습니다.', ephemeral: true });
  } catch {
    await prisma.verification.upsert({
      where: {
        guildId_userId: { guildId: interaction.guildId, userId: interaction.user.id },
      },
      create: {
        guildId: interaction.guildId,
        userId: interaction.user.id,
        success: false,
        failCount: 1,
      },
      update: { failCount: { increment: 1 }, success: false },
    });
    await interaction.reply({ content: '인증 처리 중 오류가 발생했습니다. 봇 권한/역할 위치를 확인하세요.', ephemeral: true });
  }

  return true;
}
