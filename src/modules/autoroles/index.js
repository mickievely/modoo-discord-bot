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

export const moduleKey = 'autoroles';

export async function onMemberAdd(member) {
  const bundle = await getGuildBundle(prisma, member.guild.id);
  if (!isModuleEnabled(bundle, moduleKey)) return;

  const roles = await prisma.autoRole.findMany({
    where: { guildId: member.guild.id, enabled: true },
  });

  for (const row of roles) {
    await member.roles.add(row.roleId).catch(() => null);
  }
}

export async function buildRolePanel(guildId) {
  const panel = await prisma.rolePanel.findFirst({ where: { guildId } });
  const roleIds = panel?.roleIds ?? [];

  const box = container(0xfee75c)
    .addTextDisplayComponents(
      text(`## ${panel?.title ?? '역할 선택'}`),
      text(panel?.description ?? '버튼을 눌러 역할을 받거나 해제하세요.'),
    )
    .addSeparatorComponents(separator(SeparatorSpacingSize.Small));

  if (!roleIds.length) {
    box.addTextDisplayComponents(text('설정된 역할이 없습니다.'));
    return v2Payload([box]);
  }

  const rows = [];
  let current = [];
  for (const roleId of roleIds.slice(0, 20)) {
    current.push(
      button({
        customId: `autorole:toggle:${guildId}:${roleId}`,
        label: `역할 ${roleId.slice(-4)}`,
        style: ButtonStyle.Secondary,
      }),
    );
    if (current.length === 5) {
      rows.push(actionRow(...current));
      current = [];
    }
  }
  if (current.length) rows.push(actionRow(...current));
  for (const row of rows) box.addActionRowComponents(row);

  return v2Payload([box]);
}

export async function handleInteraction(interaction) {
  if (!interaction.guildId || !interaction.isButton()) return false;
  if (!interaction.customId.startsWith('autorole:toggle:')) return false;

  const bundle = await getGuildBundle(prisma, interaction.guildId);
  if (!isModuleEnabled(bundle, moduleKey)) {
    await interaction.reply({ content: '자동 역할 기능이 비활성화되어 있습니다.', ephemeral: true });
    return true;
  }

  const parts = interaction.customId.split(':');
  const roleId = parts[3];
  const panel = await prisma.rolePanel.findFirst({ where: { guildId: interaction.guildId } });
  if (!panel?.roleIds?.includes(roleId)) {
    await interaction.reply({ content: '허용되지 않은 역할입니다.', ephemeral: true });
    return true;
  }

  const has = interaction.member.roles.cache.has(roleId);
  if (has) {
    await interaction.member.roles.remove(roleId);
    await interaction.reply({ content: `역할을 제거했습니다: <@&${roleId}>`, ephemeral: true });
  } else {
    if (!panel.multiSelect) {
      for (const id of panel.roleIds) {
        if (id !== roleId && interaction.member.roles.cache.has(id)) {
          await interaction.member.roles.remove(id).catch(() => null);
        }
      }
    }
    await interaction.member.roles.add(roleId);
    await interaction.reply({ content: `역할을 지급했습니다: <@&${roleId}>`, ephemeral: true });
  }

  return true;
}
