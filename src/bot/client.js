import {
  ActivityType,
  Client,
  GatewayIntentBits,
  Partials,
  Collection,
} from 'discord.js';

export function createClient() {
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildModeration,
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Message, Partials.Channel, Partials.GuildMember],
    presence: {
      status: 'online',
      activities: [{ type: ActivityType.Watching, name: 'moduly.dev' }],
    },
  });

  client.commands = new Collection();
  client.moduleHandlers = new Collection();

  return client;
}
