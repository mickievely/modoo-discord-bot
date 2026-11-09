import { prisma } from '../../database/client.js';
import { getGuildBundle, isModuleEnabled } from '../../services/guild-cache.js';
import { container, text, v2Payload } from '../../bot/components/v2.js';

export const moduleKey = 'welcome';

function renderTemplate(template, member) {
  return template
    .replaceAll('{user}', `<@${member.id}>`)
    .replaceAll('{username}', member.user?.username ?? member.displayName)
    .replaceAll('{server}', member.guild.name)
    .replaceAll('{memberCount}', String(member.guild.memberCount));
}

export async function onMemberAdd(member) {
  const bundle = await getGuildBundle(prisma, member.guild.id);
  if (!isModuleEnabled(bundle, moduleKey)) return;
  const welcome = bundle.welcome;
  if (!welcome?.welcomeEnabled || !welcome.welcomeChannelId) return;

  const channel = await member.guild.channels.fetch(welcome.welcomeChannelId).catch(() => null);
  if (!channel?.isTextBased()) return;

  await channel.send(
    v2Payload([
      container(0x57f287).addTextDisplayComponents(
        text(`## ${welcome.welcomeTitle}`),
        text(renderTemplate(welcome.welcomeMessage, member)),
      ),
    ]),
  );
}

export async function onMemberRemove(member) {
  const bundle = await getGuildBundle(prisma, member.guild.id);
  if (!isModuleEnabled(bundle, moduleKey)) return;
  const welcome = bundle.welcome;
  if (!welcome?.leaveEnabled || !welcome.leaveChannelId) return;

  const channel = await member.guild.channels.fetch(welcome.leaveChannelId).catch(() => null);
  if (!channel?.isTextBased()) return;

  await channel.send(
    v2Payload([
      container(0xed4245).addTextDisplayComponents(
        text(`## ${welcome.leaveTitle}`),
        text(renderTemplate(welcome.leaveMessage, member)),
      ),
    ]),
  );
}
