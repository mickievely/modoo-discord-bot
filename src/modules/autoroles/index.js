import { ButtonStyle, SeparatorSpacingSize } from 'discord.js';
import { prisma } from '../../database/client.js';
import { getGuildBundle, isModuleEnabled } from '../../services/guild-cache.js';
import {
  actionRow,
  button,
  container,
  roleSelect,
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

export async function buildRolePanel(guildId, guild) {
  const panel = await prisma.rolePanel.findFirst({ where: { guildId } });
  const roleIds = panel?.roleIds ?? [];

  const box = container(0xfee75c)
    .addTextDisplayComponents(
      text(`## ${panel?.title ?? '역할 선택'}`),
      text(panel?.description ?? '버튼을 눌러 역할을 받거나 해제하세요.'),
    )
    .addSeparatorComponents(separator(SeparatorSpacingSize.Small));

  if (!roleIds.length) {
    box.addTextDisplayComponents(text('아직 고를 역할이 없어요. 내 서버에서 역할을 넣어 주세요.'));
    return v2Payload([box]);
  }

  box.addActionRowComponents(
    actionRow(
      roleSelect({
        customId: `autorole:pick:${guildId}`,
        placeholder: '역할을 고르면 받거나 해제됩니다',
        minValues: 1,
        maxValues: 1,
      }),
    ),
  );

  const rows = [];
  let current = [];
  for (const roleId of roleIds.slice(0, 20)) {
    const roleName = guild?.roles?.cache?.get(roleId)?.name;
    current.push(
      button({
        customId: `autorole:toggle:${guildId}:${roleId}`,
        label: (roleName || `역할`).slice(0, 80),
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

async function toggleRole(interaction, panel, roleId) {
  if (!panel?.roleIds?.includes(roleId)) {
    return `허용되지 않은 역할이에요: <@&${roleId}>`;
  }
  const has = interaction.member.roles.cache.has(roleId);
  if (has) {
    await interaction.member.roles.remove(roleId);
    return `역할을 뺐어요: <@&${roleId}>`;
  }
  if (!panel.multiSelect) {
    for (const id of panel.roleIds) {
      if (id !== roleId && interaction.member.roles.cache.has(id)) {
        await interaction.member.roles.remove(id).catch(() => null);
      }
    }
  }
  await interaction.member.roles.add(roleId);
  return `역할을 줬어요: <@&${roleId}>`;
}

export async function handleInteraction(interaction) {
  if (!interaction.guildId) return false;
  const id = interaction.customId || '';
  const isToggle = interaction.isButton() && id.startsWith('autorole:toggle:');
  const isPick = interaction.isRoleSelectMenu() && id.startsWith('autorole:pick:');
  if (!isToggle && !isPick) return false;

  const bundle = await getGuildBundle(prisma, interaction.guildId);
  if (!isModuleEnabled(bundle, moduleKey)) {
    await interaction.reply({ content: '자동 역할 기능이 꺼져 있어요.', ephemeral: true });
    return true;
  }

  const panel = await prisma.rolePanel.findFirst({ where: { guildId: interaction.guildId } });
  const roleIds = isPick ? interaction.values : [id.split(':')[3]];
  const lines = [];
  for (const roleId of roleIds) {
    lines.push(await toggleRole(interaction, panel, roleId));
  }
  await interaction.reply({ content: lines.join('\n'), ephemeral: true });
  return true;
}
