import { ActivityType } from 'discord.js';
import { logger } from '../utils/logger.js';

function snapshot(client) {
  const guilds = client.guilds?.cache?.size ?? 0;
  const members = client.guilds?.cache
    ? [...client.guilds.cache.values()].reduce((n, g) => n + (g.memberCount || 0), 0)
    : 0;
  return { guilds, members };
}

function label({ guilds, members }) {
  if (!guilds) return '초대 기다리는 중 · moduly.dev';
  const people = members.toLocaleString('ko-KR');
  return `${guilds}곳 서버에서 이용 중 · ${people}명`;
}

export function refreshPresence(client) {
  if (!client?.user) return;
  const stats = snapshot(client);
  const state = label(stats);
  client.user.setPresence({
    status: 'online',
    afk: false,
    activities: [{ type: ActivityType.Watching, name: state }],
  });
  logger.info('상태 표시', stats);
}

export function startPresence(client) {
  refreshPresence(client);
  const tick = () => refreshPresence(client);
  client.on('guildCreate', tick);
  client.on('guildDelete', tick);
  setInterval(tick, 5 * 60 * 1000);
}
