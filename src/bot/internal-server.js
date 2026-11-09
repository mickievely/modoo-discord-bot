import http from 'node:http';
import { env } from '../config/env.js';
import { invalidateAll, invalidateGuild } from '../services/guild-cache.js';
import { logger } from '../utils/logger.js';

export function startInternalServer() {
  const server = http.createServer(async (req, res) => {
    const token = req.headers['x-internal-token'];
    if (token !== env.BOT_INTERNAL_TOKEN) {
      res.writeHead(401).end('unauthorized');
      return;
    }

    if (req.method === 'POST' && req.url === '/cache/invalidate') {
      let body = '';
      for await (const chunk of req) body += chunk;
      try {
        const data = body ? JSON.parse(body) : {};
        if (data.guildId) invalidateGuild(data.guildId);
        else invalidateAll();
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true }));
      } catch (err) {
        res.writeHead(400).end(String(err));
      }
      return;
    }

    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true }));
      return;
    }

    res.writeHead(404).end('not found');
  });

  server.listen(env.BOT_INTERNAL_PORT, env.BOT_INTERNAL_HOST, () => {
    logger.info('내부 API 대기', { host: env.BOT_INTERNAL_HOST, port: env.BOT_INTERNAL_PORT });
  });

  return server;
}
