import { AttachmentBuilder } from 'discord.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEFAULT_BANNER_FILE = path.join(ROOT, 'assets', 'modoo-bot-cover.png');
const DEFAULT_ATTACHMENT_NAME = 'ticket-banner.png';

/**
 * @param {{ guild?: import('discord.js').Guild | null, panel?: { bannerImageUrl?: string | null } | null }} opts
 */
export function resolveTicketPanelBranding({ guild, panel }) {
  const files = [];
  const customBanner = (panel?.bannerImageUrl || '').trim();

  let bannerUrl = customBanner || null;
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
    thumbnailUrl = guild.iconURL({ size: 256, extension: 'png', forceStatic: false });
  }

  return { bannerUrl, thumbnailUrl, files };
}