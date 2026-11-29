import { prisma } from '../database/client.js';
import { buildTicketPanel } from '../modules/tickets/index.js';
import { buildVerificationPanel } from '../modules/verification/index.js';
import { buildRolePanel } from '../modules/autoroles/index.js';
import { buildSuggestionPanel } from '../modules/suggestions/index.js';
import { invalidateGuild } from '../services/guild-cache.js';

const MODULE_BY_KIND = {
  tickets: 'tickets',
  verification: 'verification',
  autoroles: 'autoroles',
  suggestions: 'suggestions',
};

async function saveMessage(guildId, kind, channelId, messageId) {
  if (kind === 'tickets') {
    const panel = await prisma.ticketPanel.findFirst({ where: { guildId } });
    if (panel) {
      await prisma.ticketPanel.update({ where: { id: panel.id }, data: { channelId, messageId } });
    } else {
      await prisma.ticketPanel.create({ data: { guildId, channelId, messageId } });
    }
    return;
  }
  if (kind === 'verification') {
    await prisma.verificationPanel.upsert({
      where: { guildId },
      create: { guildId, channelId, messageId },
      update: { channelId, messageId },
    });
    return;
  }
  if (kind === 'autoroles') {
    const panel = await prisma.rolePanel.findFirst({ where: { guildId } });
    if (panel) {
      await prisma.rolePanel.update({ where: { id: panel.id }, data: { channelId, messageId } });
    } else {
      await prisma.rolePanel.create({ data: { guildId, channelId, messageId } });
    }
    return;
  }
  if (kind === 'suggestions') {
    await prisma.suggestionPanel.upsert({
      where: { guildId },
      create: { guildId, channelId, messageId },
      update: { channelId, messageId },
    });
  }
}

export async function publishPanel(client, { guildId, kind, channelId }) {
  const guild = await client.guilds.fetch(guildId);
  await guild.roles.fetch().catch(() => null);
  const channel = await guild.channels.fetch(channelId);
  if (!channel?.isTextBased?.()) {
    throw new Error('채팅 채널이 아니에요');
  }

  let payload;
  if (kind === 'tickets') payload = await buildTicketPanel(guildId, guild);
  else if (kind === 'verification') payload = await buildVerificationPanel(guildId);
  else if (kind === 'autoroles') payload = await buildRolePanel(guildId, guild);
  else if (kind === 'suggestions') payload = await buildSuggestionPanel(guildId);
  else throw new Error('알 수 없는 안내예요');

  const { files, ...messagePayload } = payload;
  const msg = await channel.send({ ...messagePayload, files: files?.length ? files : undefined });
  await saveMessage(guildId, kind, channel.id, msg.id);

  const moduleKey = MODULE_BY_KIND[kind];
  if (moduleKey) {
    await prisma.guildModule.upsert({
      where: { guildId_moduleKey: { guildId, moduleKey } },
      create: { guildId, moduleKey, enabled: true },
      update: { enabled: true },
    });
    invalidateGuild(guildId);
  }

  return { ok: true, channelId: channel.id, messageId: msg.id };
}
