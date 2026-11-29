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
    if not fetch_one('SELECT id FROM ticket_panels WHERE guild_id = %s', (guild['id'],)):
        execute(
            '''
            INSERT INTO ticket_panels (id, guild_id, title, description, button_label, created_at, updated_at)
            VALUES (%s, %s, %s, %s, %s, NOW(), NOW())
            ''',
            (f'tp_{guild["id"]}', guild['id'], '문의하기', '아래에서 종류를 고르면 문의 방이 열립니다.', '티켓 열기'),
        )
    seed_ticket_categories(guild['id'])
    if not fetch_one('SELECT id FROM role_panels WHERE guild_id = %s', (guild['id'],)):
        execute(
            'INSERT INTO role_panels (id, guild_id, updated_at) VALUES (%s, %s, NOW())',
            (f'rp_{guild["id"]}', guild['id']),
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


DEFAULT_TICKET_CATEGORIES = [
    ('🛒', '구매문의', '상품 구매와 결제 문의', 0),
    ('💳', '충전문의', '충전과 잔액 문의', 1),
    ('💬', '일반 문의', '그 외 궁금한 점', 2),
    ('🐛', '버그문의', '오류와 버그 제보', 3),
]


def seed_ticket_categories(guild_id):
    if fetch_one('SELECT id FROM ticket_categories WHERE guild_id = %s', (guild_id,)):
        return
    for emoji, name, description, sort_order in DEFAULT_TICKET_CATEGORIES:
        execute(
            '''
            INSERT INTO ticket_categories
                (id, guild_id, name, description, emoji, sort_order, enabled)
            VALUES (%s, %s, %s, %s, %s, %s, true)
            ''',
            (f'tc_{guild_id}_{sort_order}', guild_id, name, description, emoji, sort_order),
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


def _bot_headers():
    return {'X-Internal-Token': BOT_INTERNAL_TOKEN}


def bot_health():
    try:
        res = requests.get(
            f'{BOT_INTERNAL_URL}/health',
            headers=_bot_headers(),
            timeout=2,
        )
        if res.ok:
            return res.json()
    except requests.RequestException:
        pass
    return {'ok': False, 'ready': False, 'guilds': 0, 'members': 0}


def bot_guild_channels(guild_id):
    try:
        res = requests.get(
            f'{BOT_INTERNAL_URL}/guilds/{guild_id}/channels',
            headers=_bot_headers(),
            timeout=4,
        )
        if res.ok:
            return res.json().get('channels') or []
    except requests.RequestException:
        pass
    return []


def bot_guild_roles(guild_id):
    try:
        res = requests.get(
            f'{BOT_INTERNAL_URL}/guilds/{guild_id}/roles',
            headers=_bot_headers(),
            timeout=4,
        )
        if res.ok:
            return res.json().get('roles') or []
    except requests.RequestException:
        pass
    return []


def publish_panel(guild_id, kind, channel_id):
    try:
        res = requests.post(
            f'{BOT_INTERNAL_URL}/panels/publish',
            json={'guildId': guild_id, 'kind': kind, 'channelId': channel_id},
            headers={**_bot_headers(), 'Content-Type': 'application/json'},
            timeout=15,
        )
        if res.content:
            return res.json()
    except requests.RequestException as err:
        return {'ok': False, 'error': str(err)}
    return {'ok': False, 'error': '봇이 응답하지 않았어요'}


def bot_guild_ids():
    try:
        res = requests.get(
            f'{BOT_INTERNAL_URL}/guilds',
            headers={'X-Internal-Token': BOT_INTERNAL_TOKEN},
            timeout=2,
        )
        if res.ok:
            return set(res.json().get('ids') or [])
    except requests.RequestException:
        pass
    rows = fetch_all('SELECT id FROM guilds WHERE left_at IS NULL')
    return {r['id'] for r in rows}


def parse_id_list(raw):
    parts = (raw or '').replace(',', ' ').replace('\n', ' ').split()
    return [p.strip() for p in parts if p.strip()]


def pg_text_array(values):
    safe = [v.replace('\\', '').replace('{', '').replace('}', '').replace('"', '') for v in values]
    return '{' + ','.join(safe) + '}'


def guild_stats(guild_id):
    return {
        'tickets': fetch_one('SELECT COUNT(*)::int AS c FROM guild_tickets WHERE guild_id = %s', (guild_id,))['c'],
        'warnings': fetch_one('SELECT COUNT(*)::int AS c FROM guild_warnings WHERE guild_id = %s AND active = true', (guild_id,))['c'],
        'suggestions': fetch_one('SELECT COUNT(*)::int AS c FROM guild_suggestions WHERE guild_id = %s', (guild_id,))['c'],
    }
