const cache = new Map();
const TTL_MS = 15_000;

export function invalidateGuild(guildId) {
  cache.delete(guildId);
}

export function invalidateAll() {
  cache.clear();
}

export async function getGuildBundle(prisma, guildId) {
  const hit = cache.get(guildId);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }

  const [guild, settings, modules, welcome, logs, moderation, verifyPanel, suggestionPanel] =
    await Promise.all([
      prisma.guild.findUnique({ where: { id: guildId } }),
      prisma.guildSettings.findUnique({ where: { guildId } }),
      prisma.guildModule.findMany({ where: { guildId } }),
      prisma.welcomeSettings.findUnique({ where: { guildId } }),
      prisma.logSettings.findUnique({ where: { guildId } }),
      prisma.moderationSettings.findUnique({ where: { guildId } }),
      prisma.verificationPanel.findUnique({ where: { guildId } }),
      prisma.suggestionPanel.findUnique({ where: { guildId } }),
    ]);

  const moduleMap = Object.fromEntries(modules.map((m) => [m.moduleKey, m.enabled]));

  const data = {
    guild,
    settings,
    modules: moduleMap,
    welcome,
    logs,
    moderation,
    verifyPanel,
    suggestionPanel,
  };

  cache.set(guildId, { data, expiresAt: Date.now() + TTL_MS });
  return data;
}

export function isModuleEnabled(bundle, key) {
  return Boolean(bundle?.modules?.[key]);
}
