import {
  ChannelType,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { prisma } from '../../database/client.js';
import { isGuildAdmin } from '../../utils/permissions.js';
import { invalidateGuild } from '../../services/guild-cache.js';
import { publishPanel } from '../publish-panel.js';

export const ticketCommand = new SlashCommandBuilder()
  .setName('티켓')
  .setDescription('티켓 안내 패널을 이 채널에 바로 올립니다')
  .addChannelOption((o) =>
    o
      .setName('채널')
      .setDescription('올릴 채널. 비우면 지금 채널')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  )
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .toJSON();

export const setupCommand = new SlashCommandBuilder()
  .setName('설정패널')
  .setDescription('티켓·인증·역할·건의 안내를 채널에 올립니다')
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
  .addChannelOption((o) =>
    o
      .setName('채널')
      .setDescription('올릴 채널. 비우면 지금 채널')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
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

  if (interaction.commandName === '티켓') {
    const channel = interaction.options.getChannel('채널') || interaction.channel;
    try {
      await publishPanel(interaction.client, {
        guildId: interaction.guildId,
        kind: 'tickets',
        channelId: channel.id,
      });
      await interaction.reply({ content: `티켓 패널을 <#${channel.id}> 에 올렸어요.`, ephemeral: true });
    } catch (err) {
      await interaction.reply({ content: `올리지 못했어요. ${String(err.message || err)}`, ephemeral: true });
    }
    return true;
  }

  if (interaction.commandName === '설정패널') {
    const kind = interaction.options.getString('종류', true);
    const channel = interaction.options.getChannel('채널') || interaction.channel;
    try {
      await publishPanel(interaction.client, {
        guildId: interaction.guildId,
        kind,
        channelId: channel.id,
      });
      await interaction.reply({ content: `<#${channel.id}> 에 올렸어요.`, ephemeral: true });
    } catch (err) {
      await interaction.reply({ content: `올리지 못했어요. ${String(err.message || err)}`, ephemeral: true });
    }
    return true;
  }

  return false;
}
