import {
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { prisma } from '../../database/client.js';
import { getGuildBundle, isModuleEnabled } from '../../services/guild-cache.js';
import { isGuildModerator } from '../../utils/permissions.js';
import { container, text, v2Payload } from '../../bot/components/v2.js';

export const moduleKey = 'moderation';

export const commands = [
  new SlashCommandBuilder()
    .setName('경고')
    .setDescription('멤버에게 경고를 부여합니다')
    .addUserOption((o) => o.setName('유저').setDescription('대상').setRequired(true))
    .addStringOption((o) => o.setName('사유').setDescription('사유'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .toJSON(),
  new SlashCommandBuilder()
    .setName('경고목록')
    .setDescription('멤버의 경고 목록을 확인합니다')
    .addUserOption((o) => o.setName('유저').setDescription('대상').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .toJSON(),
  new SlashCommandBuilder()
    .setName('타임아웃')
    .setDescription('멤버를 타임아웃합니다')
    .addUserOption((o) => o.setName('유저').setDescription('대상').setRequired(true))
    .addIntegerOption((o) => o.setName('분').setDescription('분 단위').setRequired(true))
    .addStringOption((o) => o.setName('사유').setDescription('사유'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .toJSON(),
  new SlashCommandBuilder()
    .setName('킥')
    .setDescription('멤버를 추방합니다')
    .addUserOption((o) => o.setName('유저').setDescription('대상').setRequired(true))
    .addStringOption((o) => o.setName('사유').setDescription('사유'))
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .toJSON(),
  new SlashCommandBuilder()
    .setName('밴')
    .setDescription('멤버를 차단합니다')
    .addUserOption((o) => o.setName('유저').setDescription('대상').setRequired(true))
    .addStringOption((o) => o.setName('사유').setDescription('사유'))
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .toJSON(),
  new SlashCommandBuilder()
    .setName('언밴')
    .setDescription('멤버 차단을 해제합니다')
    .addStringOption((o) => o.setName('유저id').setDescription('유저 ID').setRequired(true))
    .addStringOption((o) => o.setName('사유').setDescription('사유'))
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .toJSON(),
  new SlashCommandBuilder()
    .setName('청소')
    .setDescription('최근 메시지를 삭제합니다')
    .addIntegerOption((o) => o.setName('개수').setDescription('1~100').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .toJSON(),
];

async function ensureModEnabled(interaction) {
  const bundle = await getGuildBundle(prisma, interaction.guildId);
  if (!isModuleEnabled(bundle, moduleKey)) {
    await interaction.reply({ content: '제재 기능이 비활성화되어 있습니다.', ephemeral: true });
    return null;
  }
  if (!(await isGuildModerator(interaction.member))) {
    await interaction.reply({ content: '권한이 없습니다.', ephemeral: true });
    return null;
  }
  return bundle;
}

async function applyWarnLimit(guild, userId, bundle) {
  const settings = bundle.moderation;
  const count = await prisma.warning.count({
    where: { guildId: guild.id, userId, active: true },
  });
  if (!settings || count < settings.warnLimit) return;

  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) return;

  if (settings.warnAction === 'kick') {
    await member.kick(`경고 ${settings.warnLimit}회 누적`);
  } else if (settings.warnAction === 'ban') {
    await member.ban({ reason: `경고 ${settings.warnLimit}회 누적` });
    await prisma.banRecord.create({
      data: {
        guildId: guild.id,
        userId,
        moderatorId: guild.client.user.id,
        reason: `경고 ${settings.warnLimit}회 누적`,
      },
    });
  } else {
    await member.timeout(settings.timeoutMinutes * 60_000, `경고 ${settings.warnLimit}회 누적`);
  }
}

export async function handleCommand(interaction) {
  if (!interaction.isChatInputCommand()) return false;
  const name = interaction.commandName;
  if (!['경고', '경고목록', '타임아웃', '킥', '밴', '언밴', '청소'].includes(name)) return false;

  const bundle = await ensureModEnabled(interaction);
  if (!bundle) return true;

  if (name === '경고') {
    const user = interaction.options.getUser('유저', true);
    const reason = interaction.options.getString('사유') ?? '사유 없음';
    await prisma.warning.create({
      data: {
        guildId: interaction.guildId,
        userId: user.id,
        moderatorId: interaction.user.id,
        reason,
      },
    });
    await applyWarnLimit(interaction.guild, user.id, bundle);
    await interaction.reply(
      v2Payload([
        container(0xfaa61a).addTextDisplayComponents(
          text('## 경고 부여'),
          text(`대상: <@${user.id}>\n사유: ${reason}\n처리자: <@${interaction.user.id}>`),
        ),
      ]),
    );
    return true;
  }

  if (name === '경고목록') {
    const user = interaction.options.getUser('유저', true);
    const warns = await prisma.warning.findMany({
      where: { guildId: interaction.guildId, userId: user.id, active: true },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    const body = warns.length
      ? warns.map((w, i) => `${i + 1}. ${w.reason ?? '사유 없음'} (<t:${Math.floor(w.createdAt.getTime() / 1000)}:R>)`).join('\n')
      : '활성 경고가 없습니다.';
    await interaction.reply(
      v2Payload([
        container(0xfaa61a).addTextDisplayComponents(text(`## <@${user.id}> 경고 목록`), text(body)),
      ]),
    );
    return true;
  }

  if (name === '타임아웃') {
    const user = interaction.options.getUser('유저', true);
    const minutes = interaction.options.getInteger('분', true);
    const reason = interaction.options.getString('사유') ?? '사유 없음';
    const member = await interaction.guild.members.fetch(user.id);
    await member.timeout(Math.min(minutes, 40320) * 60_000, reason);
    await interaction.reply({ content: `<@${user.id}> 님을 ${minutes}분 타임아웃했습니다.` });
    return true;
  }

  if (name === '킥') {
    const user = interaction.options.getUser('유저', true);
    const reason = interaction.options.getString('사유') ?? '사유 없음';
    const member = await interaction.guild.members.fetch(user.id);
    await member.kick(reason);
    await interaction.reply({ content: `<@${user.id}> 님을 추방했습니다.` });
    return true;
  }

  if (name === '밴') {
    const user = interaction.options.getUser('유저', true);
    const reason = interaction.options.getString('사유') ?? '사유 없음';
    await interaction.guild.members.ban(user.id, { reason });
    await prisma.banRecord.create({
      data: {
        guildId: interaction.guildId,
        userId: user.id,
        moderatorId: interaction.user.id,
        reason,
      },
    });
    await interaction.reply({ content: `<@${user.id}> 님을 차단했습니다.` });
    return true;
  }

  if (name === '언밴') {
    const userId = interaction.options.getString('유저id', true);
    const reason = interaction.options.getString('사유') ?? '사유 없음';
    await interaction.guild.members.unban(userId, reason);
    await prisma.banRecord.updateMany({
      where: { guildId: interaction.guildId, userId, active: true },
      data: { active: false, liftedAt: new Date() },
    });
    await interaction.reply({ content: `\`${userId}\` 차단을 해제했습니다.` });
    return true;
  }

  if (name === '청소') {
    const count = Math.min(Math.max(interaction.options.getInteger('개수', true), 1), 100);
    const deleted = await interaction.channel.bulkDelete(count, true);
    await interaction.reply({ content: `${deleted.size}개 메시지를 삭제했습니다.`, ephemeral: true });
    return true;
  }

  return false;
}
