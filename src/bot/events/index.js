import { Events } from 'discord.js';
import { ensureGuild, markGuildLeft } from '../../services/guild-bootstrap.js';
import { logger } from '../../utils/logger.js';
import * as tickets from '../../modules/tickets/index.js';
import * as verification from '../../modules/verification/index.js';
import * as welcome from '../../modules/welcome/index.js';
import * as autoroles from '../../modules/autoroles/index.js';
import * as moderation from '../../modules/moderation/index.js';
import * as logging from '../../modules/logging/index.js';
import * as suggestions from '../../modules/suggestions/index.js';
import { handleSetupCommands } from '../commands/setup.js';
import { startPresence } from '../presence.js';

export function registerEvents(client) {
  client.once(Events.ClientReady, () => {
    logger.info('봇 로그인 완료', { tag: client.user.tag, guilds: client.guilds.cache.size });
    startPresence(client);
  });

  client.on('guildCreate', async (guild) => {
    try {
      await ensureGuild(guild);
      logger.info('길드 참가', { guildId: guild.id, name: guild.name });
    } catch (err) {
      logger.error('guildCreate 실패', { error: String(err) });
    }
  });

  client.on('guildDelete', async (guild) => {
    try {
      await markGuildLeft(guild.id);
    } catch (err) {
      logger.error('guildDelete 실패', { error: String(err) });
    }
  });

  client.on('interactionCreate', async (interaction) => {
    try {
      if (await handleSetupCommands(interaction)) return;
      if (await moderation.handleCommand(interaction)) return;
      if (await tickets.handleInteraction(interaction)) return;
      if (await verification.handleInteraction(interaction)) return;
      if (await autoroles.handleInteraction(interaction)) return;
      if (await suggestions.handleInteraction(interaction)) return;
    } catch (err) {
      logger.error('interaction 처리 실패', { error: String(err), customId: interaction.customId });
      if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: '처리 중 오류가 발생했습니다.', ephemeral: true }).catch(() => null);
      }
    }
  });

  client.on('guildMemberAdd', async (member) => {
    await ensureGuild(member.guild).catch(() => null);
    await welcome.onMemberAdd(member).catch((e) => logger.error('welcome add', { error: String(e) }));
    await autoroles.onMemberAdd(member).catch((e) => logger.error('autorole add', { error: String(e) }));
    await logging.onMemberAdd(member).catch(() => null);
  });

  client.on('guildMemberRemove', async (member) => {
    await welcome.onMemberRemove(member).catch(() => null);
    await logging.onMemberRemove(member).catch(() => null);
  });

  client.on('messageCreate', async (message) => {
    await tickets.onMessageCreate(message).catch(() => null);
  });

  client.on('messageDelete', (message) => logging.onMessageDelete(message).catch(() => null));
  client.on('messageUpdate', (oldM, newM) => logging.onMessageUpdate(oldM, newM).catch(() => null));
  client.on('guildMemberUpdate', (o, n) => logging.onGuildMemberUpdate(o, n).catch(() => null));
  client.on('channelCreate', (c) => logging.onChannelCreate(c).catch(() => null));
  client.on('channelDelete', (c) => logging.onChannelDelete(c).catch(() => null));
  client.on('voiceStateUpdate', (o, n) => logging.onVoiceStateUpdate(o, n).catch(() => null));
  client.on('guildBanAdd', (ban) => logging.onGuildBanAdd(ban).catch(() => null));
}
