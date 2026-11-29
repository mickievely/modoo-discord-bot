import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / '.env')

DATABASE_URL = os.getenv(
    'DATABASE_URL',
    'postgresql://modoo_bot:modoo_bot_pg_2026@127.0.0.1:5432/modoobot',
)
DISCORD_CLIENT_ID = os.getenv('DISCORD_CLIENT_ID', '')
DISCORD_CLIENT_SECRET = os.getenv('DISCORD_CLIENT_SECRET', '')
DISCORD_REDIRECT_URI = os.getenv(
    'DISCORD_REDIRECT_URI',
    'https://dash.moduly.dev/auth/callback',
)
DISCORD_BOT_INVITE_PERMISSIONS = os.getenv('DISCORD_BOT_INVITE_PERMISSIONS', '8')
PUBLIC_INVITE_PATH = '/bot'
FLASK_SECRET_KEY = os.getenv('FLASK_SECRET_KEY', 'change-me')
WEB_HOST = os.getenv('WEB_HOST', '0.0.0.0')
WEB_PORT = int(os.getenv('WEB_PORT', '8742'))
BOT_INTERNAL_URL = f"http://{os.getenv('BOT_INTERNAL_HOST', '127.0.0.1')}:{os.getenv('BOT_INTERNAL_PORT', '8743')}"
BOT_INTERNAL_TOKEN = os.getenv('BOT_INTERNAL_TOKEN', 'change-me-internal-token')
SESSION_COOKIE_SECURE = os.getenv('SESSION_COOKIE_SECURE', 'true').lower() == 'true'
SESSION_COOKIE_DOMAIN = os.getenv('SESSION_COOKIE_DOMAIN', '.moduly.dev')
OWNER_DISCORD_IDS = [x.strip() for x in os.getenv('OWNER_DISCORD_IDS', '').split(',') if x.strip()]
FEATURE_REQUEST_WEBHOOK_URL = os.getenv('FEATURE_REQUEST_WEBHOOK_URL', '').strip()

MODULES = [
    ('tickets', '티켓'),
    ('verification', '인증'),
    ('welcome', '환영/퇴장'),
    ('autoroles', '자동 역할'),
    ('moderation', '제재'),
    ('logging', '로그'),
    ('suggestions', '건의'),
]
