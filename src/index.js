import { Events } from 'discord.js';
import { env } from './config/env.js';
import { createClient } from './bot/client.js';
import { registerEvents } from './bot/events/index.js';
import { startInternalServer } from './bot/internal-server.js';
import { ensureGuild } from './services/guild-bootstrap.js';
import { logger } from './utils/logger.js';
import { prisma } from './database/client.js';

const client = createClient();
registerEvents(client);
startInternalServer(client);

client.once(Events.ClientReady, async () => {
  for (const guild of client.guilds.cache.values()) {
    await ensureGuild(guild).catch((err) => logger.error('길드 동기화 실패', { guildId: guild.id, error: String(err) }));
  }
});

process.on('unhandledRejection', (err) => {
  logger.error('unhandledRejection', { error: String(err) });
});

process.on('SIGINT', async () => {
  await prisma.$disconnect();
  client.destroy();
  process.exit(0);
});

await client.login(env.DISCORD_TOKEN);
