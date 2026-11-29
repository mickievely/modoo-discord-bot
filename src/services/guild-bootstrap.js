import { prisma } from '../database/client.js';
import { invalidateGuild } from './guild-cache.js';
import { seedTicketDefaults } from './ticket-defaults.js';

const DEFAULT_MODULES = [
  'tickets',
  'verification',
  'welcome',
  'autoroles',
  'moderation',
  'logging',
  'suggestions',
];

export async function ensureGuild(guild) {
  const guildId = guild.id;

  await prisma.$transaction(async (tx) => {
    await tx.guild.upsert({
      where: { id: guildId },
      create: {
        id: guildId,
        name: guild.name,
        icon: guild.icon,
        ownerId: guild.ownerId ?? null,
        leftAt: null,
      },
      update: {
        name: guild.name,
        icon: guild.icon,
        ownerId: guild.ownerId ?? null,
        leftAt: null,
      },
    });

    await tx.guildSettings.upsert({
      where: { guildId },
      create: { guildId },
      update: {},
    });

    await tx.welcomeSettings.upsert({
      where: { guildId },
      create: { guildId },
      update: {},
    });

    await tx.logSettings.upsert({
      where: { guildId },
      create: { guildId },
      update: {},
    });

    await tx.moderationSettings.upsert({
      where: { guildId },
      create: { guildId },
      update: {},
    });

    await tx.verificationPanel.upsert({
      where: { guildId },
      create: { guildId },
      update: {},
    });

    await tx.suggestionPanel.upsert({
      where: { guildId },
      create: { guildId },
      update: {},
    });

    for (const moduleKey of DEFAULT_MODULES) {
      await tx.guildModule.upsert({
        where: { guildId_moduleKey: { guildId, moduleKey } },
        create: { guildId, moduleKey, enabled: false },
        update: {},
      });
    }

    await seedTicketDefaults(tx, guildId);
  });

  invalidateGuild(guildId);
}

export async function markGuildLeft(guildId) {
  await prisma.guild.updateMany({
    where: { id: guildId },
    data: { leftAt: new Date() },
  });
  invalidateGuild(guildId);
}
