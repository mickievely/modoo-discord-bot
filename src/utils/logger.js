const levels = ['debug', 'info', 'warn', 'error'];

function stamp() {
  return new Date().toISOString();
}

function sanitize(value) {
  if (typeof value !== 'string') return value;
  return value
    .replace(/Bot\s+[A-Za-z0-9._-]+/g, 'Bot [REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/g, 'Bearer [REDACTED]');
}

function log(level, message, meta) {
  if (!levels.includes(level)) level = 'info';
  const line = { t: stamp(), level, message: sanitize(message) };
  if (meta !== undefined) {
    line.meta = typeof meta === 'string' ? sanitize(meta) : meta;
  }
  const out = JSON.stringify(line);
  if (level === 'error') console.error(out);
  else if (level === 'warn') console.warn(out);
  else console.log(out);
}

export const logger = {
  debug: (m, meta) => log('debug', m, meta),
  info: (m, meta) => log('info', m, meta),
  warn: (m, meta) => log('warn', m, meta),
  error: (m, meta) => log('error', m, meta),
};
