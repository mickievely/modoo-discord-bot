import requests

from config import BOT_INTERNAL_TOKEN, BOT_INTERNAL_URL, MODULES
from db import execute, fetch_all, fetch_one


def notify_bot_invalidate(guild_id=None):
    try:
        requests.post(
            f'{BOT_INTERNAL_URL}/cache/invalidate',
            json={'guildId': guild_id} if guild_id else {},
            headers={'X-Internal-Token': BOT_INTERNAL_TOKEN},
            timeout=3,
        )
    except requests.RequestException:
        pass


def ensure_guild_row(guild):
    execute(
        '''
        INSERT INTO guilds (id, name, icon, owner_id, joined_at, updated_at)
        VALUES (%s, %s, %s, %s, NOW(), NOW())
        ON CONFLICT (id) DO UPDATE
        SET name = EXCLUDED.name,
            icon = EXCLUDED.icon,
            left_at = NULL,
            updated_at = NOW()
        ''',
        (guild['id'], guild.get('name'), guild.get('icon'), guild.get('owner')),
    )
    execute(
        'INSERT INTO guild_settings (guild_id, created_at, updated_at) VALUES (%s, NOW(), NOW()) ON CONFLICT (guild_id) DO NOTHING',
        (guild['id'],),
    )
    execute(
        'INSERT INTO guild_welcome_settings (guild_id) VALUES (%s) ON CONFLICT (guild_id) DO NOTHING',
        (guild['id'],),
    )
    execute(
        'INSERT INTO guild_log_settings (guild_id) VALUES (%s) ON CONFLICT (guild_id) DO NOTHING',
        (guild['id'],),
    )
    execute(
        'INSERT INTO guild_moderation_settings (guild_id) VALUES (%s) ON CONFLICT (guild_id) DO NOTHING',
        (guild['id'],),
    )
    execute(
        'INSERT INTO verification_panels (id, guild_id, updated_at) VALUES (%s, %s, NOW()) ON CONFLICT (guild_id) DO NOTHING',
        (f'vp_{guild["id"]}', guild['id']),
    )
    execute(
        'INSERT INTO suggestion_panels (id, guild_id) VALUES (%s, %s) ON CONFLICT (guild_id) DO NOTHING',
        (f'sp_{guild["id"]}', guild['id']),
    )
    for key, _ in MODULES:
        execute(
            '''
            INSERT INTO guild_modules (id, guild_id, module_key, enabled, updated_at)
            VALUES (%s, %s, %s, false, NOW())
            ON CONFLICT (guild_id, module_key) DO NOTHING
            ''',
            (f'{guild["id"]}_{key}', guild['id'], key),
        )


def get_modules(guild_id):
    rows = fetch_all(
        'SELECT module_key, enabled FROM guild_modules WHERE guild_id = %s',
        (guild_id,),
    )
    return {r['module_key']: r['enabled'] for r in rows}


def set_module(guild_id, module_key, enabled):
    execute(
        '''
        INSERT INTO guild_modules (id, guild_id, module_key, enabled, updated_at)
        VALUES (%s, %s, %s, %s, NOW())
        ON CONFLICT (guild_id, module_key)
        DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = NOW()
        ''',
        (f'{guild_id}_{module_key}', guild_id, module_key, enabled),
    )
    notify_bot_invalidate(guild_id)


def bot_guild_ids():
    rows = fetch_all('SELECT id FROM guilds WHERE left_at IS NULL')
    return {r['id'] for r in rows}


def guild_stats(guild_id):
    return {
        'tickets': fetch_one('SELECT COUNT(*)::int AS c FROM guild_tickets WHERE guild_id = %s', (guild_id,))['c'],
        'warnings': fetch_one('SELECT COUNT(*)::int AS c FROM guild_warnings WHERE guild_id = %s AND active = true', (guild_id,))['c'],
        'suggestions': fetch_one('SELECT COUNT(*)::int AS c FROM guild_suggestions WHERE guild_id = %s', (guild_id,))['c'],
    }
