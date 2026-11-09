import { REST, Routes } from 'discord.js';
import dotenv from 'dotenv';
import { commands as moderationCommands } from '../modules/moderation/index.js';
import { moduleCommand, setupCommand, ticketCategoryCommand } from './commands/setup.js';

dotenv.config();

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;

if (!token || !clientId) {
  console.error('DISCORD_TOKEN / DISCORD_CLIENT_ID 필요');
  process.exit(1);
}

const body = [...moderationCommands, setupCommand, moduleCommand, ticketCategoryCommand];

const rest = new REST({ version: '10' }).setToken(token);

await rest.put(Routes.applicationCommands(clientId), { body });
console.log(`슬래시 명령어 ${body.length}개 등록 완료`);
