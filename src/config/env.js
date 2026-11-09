import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const schema = z.object({
  DISCORD_TOKEN: z.string().min(1),
  DISCORD_CLIENT_ID: z.string().min(1),
  DISCORD_CLIENT_SECRET: z.string().optional().default(''),
  DISCORD_REDIRECT_URI: z.string().optional().default('http://192.168.0.99:8742/auth/callback'),
  DATABASE_URL: z.string().min(1),
  BOT_INTERNAL_HOST: z.string().default('127.0.0.1'),
  BOT_INTERNAL_PORT: z.coerce.number().default(8743),
  BOT_INTERNAL_TOKEN: z.string().min(8),
  NODE_ENV: z.string().default('production'),
  OWNER_DISCORD_IDS: z.string().optional().default(''),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error('환경변수 오류:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  ownerIds: parsed.data.OWNER_DISCORD_IDS.split(',').map((v) => v.trim()).filter(Boolean),
};
