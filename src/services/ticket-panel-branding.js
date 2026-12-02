import { AttachmentBuilder } from 'discord.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEFAULT_BANNER_FILE = path.join(ROOT, 'assets', 'modoo-bot-cover.png');
const DEFAULT_ATTACHMENT_NAME = 'ticket-banner.png';

/** @param {string | null | undefined} raw */
export function isUsableMediaUrl(raw) {
  if (raw == null) return false;
  const u = String(raw).trim();
  if (!u || u === 'None' || u === 'null' || u === 'undefined') return false;
  return (
    u.startsWith('https://') ||
    u.startsWith('http://') ||
    u.startsWith('attachment://')
  );
}

/**
 * @param {{ guild?: import('discord.js').Guild | null, panel?: { bannerImageUrl?: string | null } | null }} opts
 */
export function resolveTicketPanelBranding({ guild, panel }) {
  const files = [];
  const customBanner = isUsableMediaUrl(panel?.bannerImageUrl) ? String(panel.bannerImageUrl).trim() : null;

  let bannerUrl = customBanner;
  if (!bannerUrl && guild?.banner) {
    bannerUrl =
      guild.bannerURL({ size: 1024, extension: 'png', forceStatic: false }) ||
      guild.bannerURL({ size: 1024 });
  }

  if (!bannerUrl) {
    files.push(new AttachmentBuilder(DEFAULT_BANNER_FILE, { name: DEFAULT_ATTACHMENT_NAME }));
    bannerUrl = `attachment://${DEFAULT_ATTACHMENT_NAME}`;
  }

  let thumbnailUrl = null;
  if (guild?.icon) {
    const icon = guild.iconURL({ size: 256, extension: 'png', forceStatic: false });
    thumbnailUrl = isUsableMediaUrl(icon) ? icon : null;
  }

  return { bannerUrl, thumbnailUrl, files };
}