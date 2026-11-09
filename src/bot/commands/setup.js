import {
  ChannelType,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { prisma } from '../../database/client.js';
import { isGuildAdmin } from '../../utils/permissions.js';
import { buildTicketPanel } from '../../modules/tickets/index.js';
import { buildVerificationPanel } from '../../modules/verification/index.js';
import { buildRolePanel } from '../../modules/autoroles/index.js';
import { buildSuggestionPanel } from '../../modules/suggestions/index.js';
import { invalidateGuild } from '../../services/guild-cache.js';

export const setupCommand = new SlashCommandBuilder()
  .setName('설정패널')
  .setDescription('기능 패널을 현재 채널에 게시합니다')
  .addStringOption((o) =>
    o
      .setName('종류')
      .setDescription('패널 종류')
      .setRequired(true)
      .addChoices(
        { name: '티켓', value: 'tickets' },
        { name: '인증', value: 'verification' },
        { name: '역할선택', value: 'autoroles' },
        { name: '건의', value: 'suggestions' },
      ),
  )
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .toJSON();

export const moduleCommand = new SlashCommandBuilder()
  .setName('모듈')
  .setDescription('서버 기능 모듈을 켜거나 끕니다')
  .addStringOption((o) =>
    o
      .setName('이름')
      .setDescription('모듈')
      .setRequired(true)
      .addChoices(
        { name: '티켓', value: 'tickets' },
        { name: '인증', value: 'verification' },
        { name: '환영', value: 'welcome' },
        { name: '자동역할', value: 'autoroles' },
        { name: '제재', value: 'moderation' },
        { name: '로그', value: 'logging' },
        { name: '건의', value: 'suggestions' },
      ),
  )
  .addBooleanOption((o) => o.setName('활성화').setDescription('켜기/끄기').setRequired(true))
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .toJSON();

export const ticketCategoryCommand = new SlashCommandBuilder()
  .setName('티켓카테고리')
  .setDescription('티켓 카테고리를 추가합니다')
  .addStringOption((o) => o.setName('이름').setDescription('카테고리 이름').setRequired(true))
  .addChannelOption((o) =>
    o
      .setName('분류채널')
      .setDescription('생성될 티켓의 상위 카테고리 채널')
      .addChannelTypes(ChannelType.GuildCategory),
  )
  .addRoleOption((o) => o.setName('지원역할').setDescription('티켓을 볼 수 있는 역할'))
  .addIntegerOption((o) => o.setName('인한도').setDescription('유저당 최대 티켓 수'))
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .toJSON();

export async function handleSetupCommands(interaction) {
  if (!interaction.isChatInputCommand()) return false;
  if (!(await isGuildAdmin(interaction.member))) {
    await interaction.reply({ content: '관리자만 사용할 수 있습니다.', ephemeral: true });
    return true;
  }

  if (interaction.commandName === '모듈') {
    const key = interaction.options.getString('이름', true);
    const enabled = interaction.options.getBoolean('활성화', true);
    await prisma.guildModule.upsert({
      where: { guildId_moduleKey: { guildId: interaction.guildId, moduleKey: key } },
      create: { guildId: interaction.guildId, moduleKey: key, enabled },
      update: { enabled },
    });
    invalidateGuild(interaction.guildId);
    await interaction.reply({
      content: `\`${key}\` 모듈을 ${enabled ? '활성화' : '비활성화'}했습니다.`,
      ephemeral: true,
    });
    return true;
  }

  if (interaction.commandName === '티켓카테고리') {
    const name = interaction.options.getString('이름', true);
    const parent = interaction.options.getChannel('분류채널');
    const role = interaction.options.getRole('지원역할');
    const maxPerUser = interaction.options.getInteger('인한도') ?? 1;

    await prisma.ticketCategory.create({
      data: {
        guildId: interaction.guildId,
        name,
        categoryChannelId: parent?.id ?? null,
        supportRoleIds: role ? [role.id] : [],
        maxPerUser,
      },
    });

    const existingPanel = await prisma.ticketPanel.findFirst({ where: { guildId: interaction.guildId } });
    if (!existingPanel) {
      await prisma.ticketPanel.create({ data: { guildId: interaction.guildId } });
    }

    await interaction.reply({ content: `티켓 카테고리 **${name}** 을(를) 추가했습니다.`, ephemeral: true });
    return true;
  }

  if (interaction.commandName === '설정패널') {
    const kind = interaction.options.getString('종류', true);
    let payload;
    if (kind === 'tickets') payload = await buildTicketPanel(interaction.guildId);
    else if (kind === 'verification') payload = await buildVerificationPanel(interaction.guildId);
    else if (kind === 'autoroles') payload = await buildRolePanel(interaction.guildId);
    else if (kind === 'suggestions') payload = await buildSuggestionPanel(interaction.guildId);
    else {
      await interaction.reply({ content: '알 수 없는 패널입니다.', ephemeral: true });
      return true;
    }

    const msg = await interaction.channel.send(payload);
    if (kind === 'tickets') {
      const panel = await prisma.ticketPanel.findFirst({ where: { guildId: interaction.guildId } });
      if (panel) {
        await prisma.ticketPanel.update({
          where: { id: panel.id },
          data: { channelId: interaction.channel.id, messageId: msg.id },
        });
      } else {
        await prisma.ticketPanel.create({
          data: {
            guildId: interaction.guildId,
            channelId: interaction.channel.id,
            messageId: msg.id,
          },
        });
      }
    } else if (kind === 'verification') {
      await prisma.verificationPanel.upsert({
        where: { guildId: interaction.guildId },
        create: {
          guildId: interaction.guildId,
          channelId: interaction.channel.id,
          messageId: msg.id,
        },
        update: { channelId: interaction.channel.id, messageId: msg.id },
      });
    } else if (kind === 'autoroles') {
      const panel = await prisma.rolePanel.findFirst({ where: { guildId: interaction.guildId } });
      if (panel) {
        await prisma.rolePanel.update({
          where: { id: panel.id },
          data: { channelId: interaction.channel.id, messageId: msg.id },
        });
      } else {
        await prisma.rolePanel.create({
          data: {
            guildId: interaction.guildId,
            channelId: interaction.channel.id,
            messageId: msg.id,
          },
        });
      }
    } else if (kind === 'suggestions') {
      await prisma.suggestionPanel.upsert({
        where: { guildId: interaction.guildId },
        create: {
          guildId: interaction.guildId,
          channelId: interaction.channel.id,
          messageId: msg.id,
        },
        update: { channelId: interaction.channel.id, messageId: msg.id },
      });
    }

    await interaction.reply({ content: '패널을 게시했습니다.', ephemeral: true });
    return true;
  }

  return false;
}
