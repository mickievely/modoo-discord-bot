import { PermissionFlagsBits } from 'discord.js';
import { env } from '../config/env.js';
import { prisma } from '../database/client.js';

export function isBotOwner(userId) {
  return env.ownerIds.includes(userId);
}

export async function isGuildAdmin(member) {
  if (!member) return false;
  if (isBotOwner(member.id)) return true;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  if (member.permissions.has(PermissionFlagsBits.ManageGuild)) return true;

  const settings = await prisma.guildSettings.findUnique({
    where: { guildId: member.guild.id },
  });

  if (!settings) return false;
  return settings.adminRoleIds.some((roleId) => member.roles.cache.has(roleId));
}

export async function isGuildModerator(member) {
  if (await isGuildAdmin(member)) return true;
  if (!member) return false;
  if (member.permissions.has(PermissionFlagsBits.ModerateMembers)) return true;
  if (member.permissions.has(PermissionFlagsBits.KickMembers)) return true;
  if (member.permissions.has(PermissionFlagsBits.BanMembers)) return true;

  const settings = await prisma.guildSettings.findUnique({
    where: { guildId: member.guild.id },
  });

  if (!settings) return false;
  return settings.modRoleIds.some((roleId) => member.roles.cache.has(roleId));
}

export function assertSameGuild(recordGuildId, interactionGuildId) {
  if (!recordGuildId || !interactionGuildId || recordGuildId !== interactionGuildId) {
    throw new Error('GUILD_ISOLATION_VIOLATION');
  }
}
