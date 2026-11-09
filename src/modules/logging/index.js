import { AuditLogEvent } from 'discord.js';
import { prisma } from '../../database/client.js';
import { getGuildBundle, isModuleEnabled } from '../../services/guild-cache.js';
import { container, text, v2Payload } from '../../bot/components/v2.js';

export const moduleKey = 'logging';

async function sendLog(guild, enabledFlag, builder) {
  const bundle = await getGuildBundle(prisma, guild.id);
  if (!isModuleEnabled(bundle, moduleKey)) return;
  const logs = bundle.logs;
  if (!logs?.channelId || !logs[enabledFlag]) return;
  const channel = await guild.channels.fetch(logs.channelId).catch(() => null);
  if (!channel?.isTextBased()) return;
  await channel.send(v2Payload([builder()])).catch(() => null);
}

export async function onMessageDelete(message) {
  if (!message.guild || message.author?.bot) return;
  await sendLog(message.guild, 'messageDelete', () =>
    container(0xed4245).addTextDisplayComponents(
      text('## 메시지 삭제'),
      text(`채널: <#${message.channel.id}>\n작성자: <@${message.author?.id ?? 'unknown'}>\n내용: ${message.content?.slice(0, 500) || '(내용 없음)'}`),
    ),
  );
}

export async function onMessageUpdate(oldMessage, newMessage) {
  if (!newMessage.guild || newMessage.author?.bot) return;
  if (oldMessage.content === newMessage.content) return;
  await sendLog(newMessage.guild, 'messageEdit', () =>
    container(0xfaa61a).addTextDisplayComponents(
      text('## 메시지 수정'),
      text(`채널: <#${newMessage.channel.id}>\n작성자: <@${newMessage.author.id}>\n이전: ${oldMessage.content?.slice(0, 300) || '(없음)'}\n이후: ${newMessage.content?.slice(0, 300) || '(없음)'}`),
    ),
  );
}

export async function onMemberAdd(member) {
  await sendLog(member.guild, 'memberJoin', () =>
    container(0x57f287).addTextDisplayComponents(
      text('## 멤버 입장'),
      text(`유저: <@${member.id}> (${member.user.tag})\n현재 인원: ${member.guild.memberCount}`),
    ),
  );
}

export async function onMemberRemove(member) {
  await sendLog(member.guild, 'memberLeave', () =>
    container(0xed4245).addTextDisplayComponents(
      text('## 멤버 퇴장'),
      text(`유저: <@${member.id}> (${member.user?.tag ?? member.id})\n현재 인원: ${member.guild.memberCount}`),
    ),
  );
}

export async function onGuildMemberUpdate(oldMember, newMember) {
  const oldRoles = new Set(oldMember.roles.cache.keys());
  const newRoles = new Set(newMember.roles.cache.keys());
  const added = [...newRoles].filter((id) => !oldRoles.has(id));
  const removed = [...oldRoles].filter((id) => !newRoles.has(id));
  if (!added.length && !removed.length) return;

  await sendLog(newMember.guild, 'roleChange', () =>
    container(0x5865f2).addTextDisplayComponents(
      text('## 역할 변경'),
      text(
        `유저: <@${newMember.id}>\n추가: ${added.map((id) => `<@&${id}>`).join(', ') || '없음'}\n제거: ${removed.map((id) => `<@&${id}>`).join(', ') || '없음'}`,
      ),
    ),
  );
}

export async function onChannelCreate(channel) {
  if (!channel.guild) return;
  await sendLog(channel.guild, 'channelCreate', () =>
    container(0x57f287).addTextDisplayComponents(
      text('## 채널 생성'),
      text(`이름: ${channel.name}\nID: ${channel.id}`),
    ),
  );
}

export async function onChannelDelete(channel) {
  if (!channel.guild) return;
  await sendLog(channel.guild, 'channelDelete', () =>
    container(0xed4245).addTextDisplayComponents(
      text('## 채널 삭제'),
      text(`이름: ${channel.name}\nID: ${channel.id}`),
    ),
  );
}

export async function onVoiceStateUpdate(oldState, newState) {
  const guild = newState.guild || oldState.guild;
  if (!guild) return;
  if (!oldState.channelId && newState.channelId) {
    await sendLog(guild, 'voiceJoinLeave', () =>
      container(0x57f287).addTextDisplayComponents(
        text('## 음성 입장'),
        text(`유저: <@${newState.id}>\n채널: <#${newState.channelId}>`),
      ),
    );
  } else if (oldState.channelId && !newState.channelId) {
    await sendLog(guild, 'voiceJoinLeave', () =>
      container(0xed4245).addTextDisplayComponents(
        text('## 음성 퇴장'),
        text(`유저: <@${oldState.id}>\n채널: <#${oldState.channelId}>`),
      ),
    );
  }
}

export async function onGuildBanAdd(ban) {
  await sendLog(ban.guild, 'memberModeration', () =>
    container(0xed4245).addTextDisplayComponents(
      text('## 멤버 차단'),
      text(`유저: <@${ban.user.id}> (${ban.user.tag})\n사유: ${ban.reason ?? '없음'}`),
    ),
  );
}

export { AuditLogEvent };
