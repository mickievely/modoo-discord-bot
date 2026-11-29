import http from 'node:http';
import { ChannelType } from 'discord.js';
import { env } from '../config/env.js';
import { invalidateAll, invalidateGuild } from '../services/guild-cache.js';
import { publishPanel } from './publish-panel.js';
import { logger } from '../utils/logger.js';

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

export function startInternalServer(client) {
  const server = http.createServer(async (req, res) => {
    const token = req.headers['x-internal-token'];
    if (token !== env.BOT_INTERNAL_TOKEN) {
      res.writeHead(401).end('unauthorized');
      return;
    }

    const url = req.url.split('?')[0];

    if (req.method === 'POST' && url === '/cache/invalidate') {
      let body = '';
      for await (const chunk of req) body += chunk;
      try {
        const data = body ? JSON.parse(body) : {};
        if (data.guildId) invalidateGuild(data.guildId);
        else invalidateAll();
        json(res, 200, { ok: true });
      } catch (err) {
        res.writeHead(400).end(String(err));
      }
      return;
    }

    if (req.method === 'GET' && url === '/health') {
      const guilds = client?.guilds?.cache;
      json(res, 200, {
        ok: true,
        ready: Boolean(client?.isReady?.()),
        guilds: guilds?.size ?? 0,
        members: guilds ? [...guilds.values()].reduce((n, g) => n + (g.memberCount || 0), 0) : 0,
        user: client?.user?.tag ?? null,
      });
      return;
    }

    if (req.method === 'GET' && url === '/guilds') {
      const ids = client?.guilds?.cache ? [...client.guilds.cache.keys()] : [];
      json(res, 200, { ok: true, ids });
      return;
    }

    const guildMeta = url.match(/^\/guilds\/(\d+)\/(channels|roles)$/);
    if (req.method === 'GET' && guildMeta) {
      const [, guildId, kind] = guildMeta;
      try {
        const guild = await client.guilds.fetch(guildId);
        if (kind === 'channels') {
          const fetched = await guild.channels.fetch();
          const channels = [...fetched.values()]
            .filter((c) => c && (c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement))
            .sort((a, b) => (a.rawPosition ?? 0) - (b.rawPosition ?? 0))
            .map((c) => ({ id: c.id, name: c.name, parent: c.parent?.name || null }));
          json(res, 200, { ok: true, channels });
          return;
        }
        const fetched = await guild.roles.fetch();
        const roles = [...fetched.values()]
          .filter((r) => r && r.id !== guild.id && !r.managed)
          .sort((a, b) => (b.position ?? 0) - (a.position ?? 0))
          .map((r) => ({ id: r.id, name: r.name }));
        json(res, 200, { ok: true, roles });
      } catch (err) {
        json(res, 404, { ok: false, error: String(err.message || err) });
      }
      return;
    }

    if (req.method === 'POST' && url === '/panels/publish') {
      let body = '';
      for await (const chunk of req) body += chunk;
      try {
        const data = body ? JSON.parse(body) : {};
        const result = await publishPanel(client, {
          guildId: data.guildId,
          kind: data.kind,
          channelId: data.channelId,
        });
        json(res, 200, result);
      } catch (err) {
        json(res, 400, { ok: false, error: String(err.message || err) });
      }
      return;
    }

    res.writeHead(404).end('not found');
  });

  server.listen(env.BOT_INTERNAL_PORT, env.BOT_INTERNAL_HOST, () => {
    logger.info('내부 API 대기', { host: env.BOT_INTERNAL_HOST, port: env.BOT_INTERNAL_PORT });
  });

  return server;
}
