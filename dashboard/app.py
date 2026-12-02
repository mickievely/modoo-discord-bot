import time
from functools import wraps
from urllib.parse import urlencode

from uuid import uuid4

from flask import (
    Flask,
    abort,
    flash,
    jsonify,
    redirect,
    render_template,
    request,
    session,
    url_for,
)
from flask_session import Session

from auth_discord import (
    avatar_url,
    exchange_code,
    fetch_user,
    manageable_guilds,
    new_state,
    oauth_url,
)
from csrf import csrf_protect, ensure_csrf
from routes.feature_requests import bp as feature_requests_bp
from config import (
    DISCORD_BOT_INVITE_PERMISSIONS,
    DISCORD_CLIENT_ID,
    FLASK_SECRET_KEY,
    MODULES,
    OWNER_DISCORD_IDS,
    SESSION_COOKIE_DOMAIN,
    SESSION_COOKIE_SECURE,
    WEB_HOST,
    WEB_PORT,
)
from db import execute, fetch_all, fetch_one
from hosts import URLS, resolve_site
from services import (
    bot_guild_channels,
    bot_guild_ids,
    bot_guild_roles,
    bot_health,
    ensure_guild_row,
    get_modules,
    guild_stats,
    notify_bot_invalidate,
    parse_id_list,
    pg_text_array,
    publish_panel as bot_publish_panel,
    set_module,
)

PUBLIC_COMMANDS = [
    {'name': '/티켓', 'group': '설정', 'summary': '티켓 안내 패널을 채널에 바로 올립니다'},
    {'name': '/설정패널', 'group': '설정', 'summary': '티켓·인증·역할·건의 안내를 고른 채널에 올립니다'},
    {'name': '/모듈', 'group': '설정', 'summary': '서버 기능을 켜거나 끕니다'},
    {'name': '/경고', 'group': '제재', 'summary': '경고를 줍니다'},
    {'name': '/경고목록', 'group': '제재', 'summary': '경고 기록을 봅니다'},
    {'name': '/타임아웃', 'group': '제재', 'summary': '잠시 채팅을 막습니다'},
    {'name': '/킥', 'group': '제재', 'summary': '서버에서 내보냅니다'},
    {'name': '/밴', 'group': '제재', 'summary': '서버에서 차단합니다'},
    {'name': '/언밴', 'group': '제재', 'summary': '차단을 해제합니다'},
    {'name': '/청소', 'group': '제재', 'summary': '메시지를 지웁니다'},
]

app = Flask(__name__)
app.config.update(
    SECRET_KEY=FLASK_SECRET_KEY,
    SESSION_TYPE='filesystem',
    SESSION_FILE_DIR=str((__import__('pathlib').Path(__file__).parent / 'flask_session').resolve()),
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE='Lax',
    SESSION_COOKIE_SECURE=SESSION_COOKIE_SECURE,
    SESSION_COOKIE_DOMAIN=SESSION_COOKIE_DOMAIN,
    PERMANENT_SESSION_LIFETIME=60 * 60 * 24 * 7,
)
(__import__('pathlib').Path(app.config['SESSION_FILE_DIR'])).mkdir(parents=True, exist_ok=True)
Session(app)
app.register_blueprint(feature_requests_bp)


@app.after_request
def add_cors(resp):
    if current_site() == 'api' or request.path.startswith('/static/brand'):
        resp.headers['Access-Control-Allow-Origin'] = '*'
        methods = 'GET, OPTIONS'
        if request.path == '/v1/feature-requests':
            methods = 'GET, POST, OPTIONS'
        resp.headers['Access-Control-Allow-Methods'] = methods
        resp.headers['Access-Control-Allow-Headers'] = 'Content-Type'
    if resp.mimetype == 'text/html':
        resp.headers['Cache-Control'] = 'no-store'
    return resp


def current_site():
    return resolve_site(request.host)


def site_required(*allowed):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if current_site() not in allowed:
                abort(404)
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if current_site() != 'dash':
            return redirect(URLS['dash'] + '/login')
        if not session.get('user'):
            return redirect(url_for('login'))
        return fn(*args, **kwargs)

    return wrapper


def require_guild_access(guild_id):
    user = session.get('user') or {}
    if user.get('id') in OWNER_DISCORD_IDS:
        return True
    allowed = session.get('manageable_guild_ids') or []
    if guild_id not in allowed:
        abort(403)
    return True


@app.before_request
def _csrf_bootstrap():
    host = request.host.split(':')[0]
    if host.replace('.', '').isdigit() or host in ('localhost', '127.0.0.1'):
        app.config['SESSION_COOKIE_DOMAIN'] = None
        app.config['SESSION_COOKIE_SECURE'] = False
    else:
        app.config['SESSION_COOKIE_DOMAIN'] = SESSION_COOKIE_DOMAIN
        app.config['SESSION_COOKIE_SECURE'] = SESSION_COOKIE_SECURE
    ensure_csrf()


def discord_invite_url(guild_id=None):
    params = {
        'client_id': DISCORD_CLIENT_ID,
        'permissions': DISCORD_BOT_INVITE_PERMISSIONS or '8',
        'integration_type': '0',
        'scope': 'bot applications.commands',
    }
    if guild_id:
        params['guild_id'] = guild_id
        params['disable_guild_select'] = 'true'
    return 'https://discord.com/oauth2/authorize?' + urlencode(params)


@app.context_processor
def inject_globals():
    return {
        'csrf_token': ensure_csrf(),
        'current_user': session.get('user'),
        'modules_meta': MODULES,
        'site_urls': URLS,
        'current_site': current_site(),
        'bot_invite_url': URLS['home'] + '/bot',
        'discord_invite_url': discord_invite_url(),
        'public_commands': PUBLIC_COMMANDS,
        'checks': service_status(),
    }


_STATUS_CACHE = {'at': 0, 'data': None}


def service_status():
    now = time.time()
    cached = _STATUS_CACHE['data']
    if cached and now - _STATUS_CACHE['at'] < 5:
        return cached
    checks = {
        'web': True,
        'database': False,
        'bot': False,
        'ready': False,
        'guilds': 0,
        'members': 0,
        'bot_tag': '',
        'ok': False,
    }
    try:
        fetch_one('SELECT 1 AS ok')
        checks['database'] = True
    except Exception:
        checks['database'] = False
    health = bot_health()
    checks['ready'] = bool(health.get('ready'))
    checks['bot'] = bool(health.get('ok')) and checks['ready']
    checks['guilds'] = int(health.get('guilds') or 0)
    checks['members'] = int(health.get('members') or 0)
    checks['bot_tag'] = health.get('user') or ''
    checks['ok'] = checks['web'] and checks['database'] and checks['bot']
    _STATUS_CACHE['at'] = now
    _STATUS_CACHE['data'] = checks
    return checks


def form_id_list(name):
    values = [v.strip() for v in request.form.getlist(name) if v and v.strip()]
    if values and all(v.isdigit() for v in values):
        return values
    return parse_id_list(request.form.get(name, ''))


@app.get('/')
def index():
    site = current_site()
    if site == 'home':
        return render_template('home.html')
    if site == 'docs':
        return render_template('docs.html')
    if site == 'status':
        return render_template('status.html', checks=service_status())
    if site == 'api':
        return api_root()
    if session.get('user'):
        return redirect(url_for('servers'))
    return render_template('login.html')


@app.get('/login')
def login():
    if current_site() != 'dash':
        return redirect(URLS['dash'] + '/login')
    if session.get('user'):
        return redirect(url_for('servers'))
    return render_template('login.html')


@app.get('/auth/discord')
def auth_discord():
    if current_site() != 'dash':
        return redirect(URLS['dash'] + '/login')
    state = new_state()
    session['oauth_state'] = state
    return redirect(oauth_url(state))


@app.get('/auth/callback')
def auth_callback():
    if request.args.get('state') != session.get('oauth_state'):
        abort(400, 'Invalid OAuth state')
    code = request.args.get('code')
    if not code:
        abort(400, 'Missing code')

    token = exchange_code(code)
    access_token = token['access_token']
    user = fetch_user(access_token)
    guilds = manageable_guilds(access_token)

    session.clear()
    session['user'] = {
        'id': user['id'],
        'username': user.get('global_name') or user.get('username'),
        'avatar': avatar_url(user),
    }
    session['access_token'] = access_token
    session['manageable_guild_ids'] = [g['id'] for g in guilds]
    session['guilds_cache'] = guilds
    ensure_csrf()
    return redirect(url_for('servers'))


@app.post('/logout')
def logout():
    csrf_protect()
    session.clear()
    return redirect(url_for('index'))


@app.get('/servers')
@login_required
def servers():
    guilds = session.get('guilds_cache') or []
    joined_ids = bot_guild_ids()
    for g in guilds:
        g['bot_joined'] = g['id'] in joined_ids
    return render_template(
        'servers.html',
        guilds=guilds,
        joined_count=sum(1 for g in guilds if g.get('bot_joined')),
        server_count=len(guilds),
    )


@app.get('/servers/<guild_id>')
@login_required
def server_detail(guild_id):
    require_guild_access(guild_id)
    guild = next((g for g in (session.get('guilds_cache') or []) if g['id'] == guild_id), None)
    if not guild:
        abort(404)
    ensure_guild_row(guild)
    modules = get_modules(guild_id)
    stats = guild_stats(guild_id)
    welcome = fetch_one('SELECT * FROM guild_welcome_settings WHERE guild_id = %s', (guild_id,))
    logs = fetch_one('SELECT * FROM guild_log_settings WHERE guild_id = %s', (guild_id,))
    verify = fetch_one('SELECT * FROM verification_panels WHERE guild_id = %s', (guild_id,))
    moderation = fetch_one('SELECT * FROM guild_moderation_settings WHERE guild_id = %s', (guild_id,))
    ticket_panel = fetch_one('SELECT * FROM ticket_panels WHERE guild_id = %s', (guild_id,))
    ticket_cats = fetch_all('SELECT * FROM ticket_categories WHERE guild_id = %s ORDER BY sort_order, name', (guild_id,))
    role_panel = fetch_one('SELECT * FROM role_panels WHERE guild_id = %s', (guild_id,))
    auto_roles = fetch_all('SELECT * FROM guild_autoroles WHERE guild_id = %s', (guild_id,))
    suggestion = fetch_one('SELECT * FROM suggestion_panels WHERE guild_id = %s', (guild_id,))
    joined = guild_id in bot_guild_ids()
    return render_template(
        'server.html',
        guild=guild,
        modules=modules,
        stats=stats,
        welcome=welcome,
        logs=logs,
        verify=verify,
        moderation=moderation,
        ticket_panel=ticket_panel,
        ticket_cats=ticket_cats,
        role_panel=role_panel,
        auto_roles=auto_roles,
        suggestion=suggestion,
        bot_joined=joined,
        channels=bot_guild_channels(guild_id) if joined else [],
        roles=bot_guild_roles(guild_id) if joined else [],
        module_on=sum(1 for _, enabled in (modules or {}).items() if enabled),
        module_total=len(MODULES),
    )


@app.post('/servers/<guild_id>/modules')
@login_required
def update_modules(guild_id):
    require_guild_access(guild_id)
    csrf_protect()
    for key, _ in MODULES:
        enabled = request.form.get(f'module_{key}') == 'on'
        set_module(guild_id, key, enabled)
    flash('기능 설정이 저장되었습니다.', 'ok')
    return redirect(url_for('server_detail', guild_id=guild_id))


@app.post('/servers/<guild_id>/welcome')
@login_required
def update_welcome(guild_id):
    require_guild_access(guild_id)
    csrf_protect()
    execute(
        '''
        UPDATE guild_welcome_settings
        SET welcome_enabled = %s,
            leave_enabled = %s,
            welcome_channel_id = NULLIF(%s, ''),
            leave_channel_id = NULLIF(%s, ''),
            welcome_message = %s,
            leave_message = %s,
            welcome_title = %s,
            leave_title = %s
        WHERE guild_id = %s
        ''',
        (
            request.form.get('welcome_enabled') == 'on',
            request.form.get('leave_enabled') == 'on',
            request.form.get('welcome_channel_id', '').strip(),
            request.form.get('leave_channel_id', '').strip(),
            request.form.get('welcome_message', '').strip() or '{user} 님 환영합니다!',
            request.form.get('leave_message', '').strip() or '{user} 님이 떠났습니다.',
            request.form.get('welcome_title', '').strip() or '환영합니다',
            request.form.get('leave_title', '').strip() or '안녕히 가세요',
            guild_id,
        ),
    )
    notify_bot_invalidate(guild_id)
    flash('환영/퇴장 설정이 저장되었습니다.', 'ok')
    return redirect(url_for('server_detail', guild_id=guild_id))


@app.post('/servers/<guild_id>/logs')
@login_required
def update_logs(guild_id):
    require_guild_access(guild_id)
    csrf_protect()
    flags = [
        'message_delete',
        'message_edit',
        'member_join',
        'member_leave',
        'role_change',
        'channel_create',
        'channel_delete',
        'member_moderation',
        'voice_join_leave',
        'ticket_events',
        'verification_events',
    ]
    values = [request.form.get(f) == 'on' for f in flags]
    execute(
        f'''
        UPDATE guild_log_settings
        SET channel_id = NULLIF(%s, ''),
            {', '.join(f'{f} = %s' for f in flags)}
        WHERE guild_id = %s
        ''',
        (request.form.get('channel_id', '').strip(), *values, guild_id),
    )
    notify_bot_invalidate(guild_id)
    flash('기록 설정이 저장되었습니다.', 'ok')
    return redirect(url_for('server_detail', guild_id=guild_id))


@app.post('/servers/<guild_id>/verification')
@login_required
def update_verification(guild_id):
    require_guild_access(guild_id)
    csrf_protect()
    execute(
        '''
        UPDATE verification_panels
        SET title = %s,
            description = %s,
            button_label = %s,
            role_id = NULLIF(%s, ''),
            fail_limit = %s,
            updated_at = NOW()
        WHERE guild_id = %s
        ''',
        (
            request.form.get('title', '서버 인증').strip(),
            request.form.get('description', '').strip(),
            request.form.get('button_label', '인증하기').strip(),
            request.form.get('role_id', '').strip(),
            int(request.form.get('fail_limit') or 5),
            guild_id,
        ),
    )
    notify_bot_invalidate(guild_id)
    flash('인증 설정이 저장되었습니다.', 'ok')
    return redirect(url_for('server_detail', guild_id=guild_id))


@app.post('/servers/<guild_id>/moderation')
@login_required
def update_moderation(guild_id):
    require_guild_access(guild_id)
    csrf_protect()
    execute(
        '''
        UPDATE guild_moderation_settings
        SET warn_limit = %s,
            warn_action = %s,
            timeout_minutes = %s,
            log_channel_id = NULLIF(%s, '')
        WHERE guild_id = %s
        ''',
        (
            int(request.form.get('warn_limit') or 3),
            request.form.get('warn_action') or 'timeout',
            int(request.form.get('timeout_minutes') or 60),
            request.form.get('log_channel_id', '').strip(),
            guild_id,
        ),
    )
    notify_bot_invalidate(guild_id)
    flash('제재 설정이 저장되었습니다.', 'ok')
    return redirect(url_for('server_detail', guild_id=guild_id))


@app.post('/servers/<guild_id>/tickets')
@login_required
def update_tickets(guild_id):
    require_guild_access(guild_id)
    csrf_protect()
    title = request.form.get('title', '티켓 생성').strip() or '티켓 생성'
    description = request.form.get('description', '').strip() or '종류를 고르면 문의 방이 열립니다.'
    button_label = request.form.get('button_label', '티켓 열기').strip() or '티켓 열기'
    banner_image_url = request.form.get('banner_image_url', '').strip() or None
    if banner_image_url and banner_image_url.lower() in ('none', 'null', 'undefined'):
        banner_image_url = None
    existing = fetch_one('SELECT id FROM ticket_panels WHERE guild_id = %s', (guild_id,))
    if existing:
        execute(
            'UPDATE ticket_panels SET title = %s, description = %s, button_label = %s, banner_image_url = NULLIF(%s, \'\'), updated_at = NOW() WHERE id = %s',
            (title, description, button_label, banner_image_url or '', existing['id']),
        )
    else:
        execute(
            '''
            INSERT INTO ticket_panels (id, guild_id, title, description, button_label, banner_image_url, created_at, updated_at)
            VALUES (%s, %s, %s, %s, %s, NULLIF(%s, \'\'), NOW(), NOW())
            ''',
            (f'tp_{guild_id}', guild_id, title, description, button_label, banner_image_url or ''),
        )
    notify_bot_invalidate(guild_id)
    flash('티켓 안내 문구가 저장되었습니다.', 'ok')
    return redirect(url_for('server_detail', guild_id=guild_id) + '#pane-tickets')


@app.post('/servers/<guild_id>/tickets/categories')
@login_required
def add_ticket_category(guild_id):
    require_guild_access(guild_id)
    csrf_protect()
    name = request.form.get('name', '').strip()
    if not name:
        flash('티켓 종류 이름을 넣어 주세요.', 'ok')
        return redirect(url_for('server_detail', guild_id=guild_id) + '#pane-tickets')
    role_ids = form_id_list('support_role_ids')
    emoji = (request.form.get('emoji') or '').strip() or None
    execute(
        '''
        INSERT INTO ticket_categories
            (id, guild_id, name, description, emoji, category_channel_id, support_role_ids, max_per_user, sort_order, enabled)
        VALUES (%s, %s, %s, %s, %s, NULLIF(%s, ''), %s::varchar[], %s, %s, true)
        ''',
        (
            f'tc_{uuid4().hex[:20]}',
            guild_id,
            name,
            request.form.get('description', '').strip() or None,
            emoji,
            request.form.get('category_channel_id', '').strip(),
            pg_text_array(role_ids),
            int(request.form.get('max_per_user') or 1),
            int(fetch_one('SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM ticket_categories WHERE guild_id = %s', (guild_id,))['n']),
        ),
    )
    notify_bot_invalidate(guild_id)
    flash('티켓 종류가 추가되었습니다.', 'ok')
    return redirect(url_for('server_detail', guild_id=guild_id) + '#pane-tickets')


@app.post('/servers/<guild_id>/tickets/categories/<cat_id>')
@login_required
def update_ticket_category(guild_id, cat_id):
    require_guild_access(guild_id)
    csrf_protect()
    name = request.form.get('name', '').strip()
    if not name:
        flash('티켓 종류 이름을 넣어 주세요.', 'ok')
        return redirect(url_for('server_detail', guild_id=guild_id) + '#pane-tickets')
    execute(
        '''
        UPDATE ticket_categories
        SET name = %s,
            description = %s,
            emoji = %s,
            max_per_user = %s
        WHERE id = %s AND guild_id = %s
        ''',
        (
            name,
            request.form.get('description', '').strip() or None,
            (request.form.get('emoji') or '').strip() or None,
            int(request.form.get('max_per_user') or 1),
            cat_id,
            guild_id,
        ),
    )
    notify_bot_invalidate(guild_id)
    flash('티켓 종류를 저장했습니다.', 'ok')
    return redirect(url_for('server_detail', guild_id=guild_id) + '#pane-tickets')


@app.post('/servers/<guild_id>/tickets/categories/<cat_id>/delete')
@login_required
def delete_ticket_category(guild_id, cat_id):
    require_guild_access(guild_id)
    csrf_protect()
    execute('DELETE FROM ticket_categories WHERE id = %s AND guild_id = %s', (cat_id, guild_id))
    notify_bot_invalidate(guild_id)
    flash('티켓 종류를 지웠습니다.', 'ok')
    return redirect(url_for('server_detail', guild_id=guild_id) + '#pane-tickets')


@app.post('/servers/<guild_id>/roles')
@login_required
def update_roles(guild_id):
    require_guild_access(guild_id)
    csrf_protect()
    role_ids = form_id_list('role_ids')
    join_ids = form_id_list('join_role_ids')
    title = request.form.get('title', '역할 선택').strip() or '역할 선택'
    description = request.form.get('description', '').strip() or '원하는 역할을 고르세요.'
    multi = request.form.get('multi_select') == 'on'
    existing = fetch_one('SELECT id FROM role_panels WHERE guild_id = %s', (guild_id,))
    if existing:
        execute(
            'UPDATE role_panels SET title = %s, description = %s, multi_select = %s, role_ids = %s::varchar[], updated_at = NOW() WHERE id = %s',
            (title, description, multi, pg_text_array(role_ids), existing['id']),
        )
    else:
        execute(
            '''
            INSERT INTO role_panels (id, guild_id, title, description, multi_select, role_ids, updated_at)
            VALUES (%s, %s, %s, %s, %s, %s::varchar[], NOW())
            ''',
            (f'rp_{guild_id}', guild_id, title, description, multi, pg_text_array(role_ids)),
        )
    execute('DELETE FROM guild_autoroles WHERE guild_id = %s', (guild_id,))
    for role_id in join_ids:
        execute(
            '''
            INSERT INTO guild_autoroles (id, guild_id, role_id, enabled)
            VALUES (%s, %s, %s, true)
            ON CONFLICT (guild_id, role_id) DO UPDATE SET enabled = true
            ''',
            (f'ar_{guild_id}_{role_id}', guild_id, role_id),
        )
    notify_bot_invalidate(guild_id)
    flash('역할 설정이 저장되었습니다.', 'ok')
    return redirect(url_for('server_detail', guild_id=guild_id) + '#pane-roles')


@app.post('/servers/<guild_id>/suggestions')
@login_required
def update_suggestions(guild_id):
    require_guild_access(guild_id)
    csrf_protect()
    execute(
        '''
        UPDATE suggestion_panels
        SET title = %s,
            description = %s,
            review_channel_id = NULLIF(%s, '')
        WHERE guild_id = %s
        ''',
        (
            request.form.get('title', '건의하기').strip() or '건의하기',
            request.form.get('description', '').strip() or '버튼을 눌러 의견을 남겨 주세요.',
            request.form.get('review_channel_id', '').strip(),
            guild_id,
        ),
    )
    notify_bot_invalidate(guild_id)
    flash('건의 설정이 저장되었습니다.', 'ok')
    return redirect(url_for('server_detail', guild_id=guild_id) + '#pane-suggest')


PANEL_HASH = {
    'tickets': '#pane-tickets',
    'verification': '#pane-verify',
    'autoroles': '#pane-roles',
    'suggestions': '#pane-suggest',
}


@app.post('/servers/<guild_id>/panels/publish')
@login_required
def publish_panel(guild_id):
    require_guild_access(guild_id)
    csrf_protect()
    kind = (request.form.get('kind') or '').strip()
    channel_id = (request.form.get('channel_id') or '').strip()
    pane = PANEL_HASH.get(kind, '')
    if kind not in PANEL_HASH:
        flash('올릴 안내 종류를 다시 고르세요.', 'ok')
        return redirect(url_for('server_detail', guild_id=guild_id))
    if not channel_id:
        flash('올릴 채널을 고르세요.', 'ok')
        return redirect(url_for('server_detail', guild_id=guild_id) + pane)
    if guild_id not in bot_guild_ids():
        flash('먼저 이 서버에 봇을 초대해 주세요.', 'ok')
        return redirect(url_for('server_detail', guild_id=guild_id) + pane)
    result = bot_publish_panel(guild_id, kind, channel_id)
    if result.get('ok'):
        flash('채널에 올렸어요. 바로 쓸 수 있어요.', 'ok')
    else:
        flash(f'올리지 못했어요. {result.get("error") or "잠시 후 다시 시도해 주세요."}', 'ok')
    return redirect(url_for('server_detail', guild_id=guild_id) + pane)


@app.get('/bot')
@app.get('/invite')
def invite_bot():
    guild_id = (request.args.get('guild') or request.args.get('guild_id') or '').strip()
    return redirect(discord_invite_url(guild_id or None), code=302)


LEGAL = {
    'terms': {
        'heading': '이용 약관',
        'lead': 'Modu를 쓸 때 서로 지키는 약속입니다. 끝까지 무료입니다.',
        'sections': [
            {
                'title': '서비스',
                'paras': [
                    'Modu는 디스코드 서버를 돕는 무료 봇입니다. 티켓, 인증, 환영, 역할, 기록, 제재, 건의를 제공합니다.',
                    '서버마다 설정이 나뉩니다. 한 서버의 설정이 다른 서버로 넘어가지 않습니다.',
                ],
            },
            {
                'title': '계정',
                'paras': [
                    '내 서버는 Discord 로그인으로만 들어옵니다. 비밀번호를 따로 만들지 않습니다.',
                    '서버를 바꿀 권한이 있는 사람만 그 서버 설정을 볼 수 있습니다.',
                ],
            },
            {
                'title': '사용',
                'paras': [
                    '다른 사람을 괴롭히거나, 법을 어기거나, Discord 운영 정책을 깨는 데 쓰면 안 됩니다.',
                    '문제가 있으면 기능을 끄거나 봇을 서버에서 내보낼 수 있습니다.',
                ],
            },
            {
                'title': '바뀌는 내용',
                'paras': [
                    '서비스를 더 좋게 바꾸거나 잠시 멈출 수 있습니다. 중요한 내용은 이 페이지에 남깁니다.',
                ],
            },
            {
                'title': '문의',
                'paras': [
                    '초대 주소는 https://moduly.dev/bot 입니다. 설정은 https://dash.moduly.dev 입니다.',
                ],
            },
        ],
    },
    'privacy': {
        'heading': '개인정보',
        'lead': '필요한 것만 받고, 서버 밖으로 팔지 않습니다.',
        'sections': [
            {
                'title': '받는 정보',
                'paras': [
                    '봇이 서버에 들어오면 서버 이름, 서버 번호, 채널·역할 번호, 설정한 문구를 저장합니다.',
                    '내 서버에 들어오면 Discord가 알려 주는 이름, 프로필 사진, 관리 중인 서버 목록을 잠시 씁니다.',
                    '티켓·건의·경고를 쓰면 그 내용과 작성한 사람 번호가 해당 서버 기록에 남습니다.',
                ],
            },
            {
                'title': '쓰는 이유',
                'paras': [
                    '기능을 켜고, 안내를 올리고, 로그인을 유지하려고만 씁니다.',
                    '광고에 팔거나 다른 회사에 넘기지 않습니다.',
                ],
            },
            {
                'title': '보관',
                'paras': [
                    '봇을 서버에서 내보내면 그 서버 설정은 더 이상 쓰이지 않습니다.',
                    '내 서버에서 나가기를 누르면 로그인 정보가 지워집니다.',
                ],
            },
            {
                'title': '쿠키',
                'paras': [
                    '로그인을 유지하려고만 쿠키를 씁니다. 광고 추적용 쿠키는 없습니다.',
                ],
            },
        ],
    },
}


@app.get('/terms')
def terms_page():
    if current_site() != 'home':
        return redirect(URLS['home'] + '/terms')
    data = LEGAL['terms']
    return render_template('legal.html', kind='terms', **data)


@app.get('/privacy')
def privacy_page():
    if current_site() != 'home':
        return redirect(URLS['home'] + '/privacy')
    data = LEGAL['privacy']
    return render_template('legal.html', kind='privacy', **data)


@app.get('/guide')
@app.get('/commands')
def docs_guide():
    if current_site() != 'docs':
        return redirect(URLS['docs'])
    return render_template('docs.html')


@app.get('/api')
def docs_api_page():
    if current_site() == 'api':
        return api_root()
    if current_site() != 'docs':
        return redirect(URLS['docs'] + '/api')
    return render_template('api.html')


@app.route('/health', methods=['GET', 'OPTIONS'])
def health():
    if request.method == 'OPTIONS':
        return ('', 204)
    return jsonify({'ok': True})


def api_root():
    return jsonify({
        'ok': True,
        'name': 'Modu API',
        'version': 'v1',
        'docs': URLS['docs'] + '/api',
        'openapi': URLS['api'] + '/openapi.json',
        'endpoints': [
            {'method': 'GET', 'path': '/health'},
            {'method': 'GET', 'path': '/v1/info'},
            {'method': 'GET', 'path': '/v1/status'},
            {'method': 'GET', 'path': '/v1/invite'},
            {'method': 'GET', 'path': '/v1/modules'},
            {'method': 'GET', 'path': '/v1/commands'},
            {'method': 'POST', 'path': '/v1/feature-requests'},
        ],
    })


@app.route('/v1/status', methods=['GET', 'OPTIONS'])
@site_required('api', 'status')
def api_status():
    if request.method == 'OPTIONS':
        return ('', 204)
    return jsonify(service_status())


@app.route('/v1/info', methods=['GET', 'OPTIONS'])
@site_required('api')
def api_info():
    if request.method == 'OPTIONS':
        return ('', 204)
    return jsonify({
        'ok': True,
        'name': 'Modu',
        'domain': 'moduly.dev',
        'sites': URLS,
        'modules': [{'key': key, 'name': label} for key, label in MODULES],
        'free': True,
        'invite': URLS['home'] + '/bot',
        'featureRequests': URLS['home'] + '/features/request',
    })


@app.route('/v1/invite', methods=['GET', 'OPTIONS'])
@site_required('api')
def api_invite():
    if request.method == 'OPTIONS':
        return ('', 204)
    return jsonify({
        'ok': True,
        'url': URLS['home'] + '/bot',
        'discord': discord_invite_url(),
    })


@app.route('/v1/modules', methods=['GET', 'OPTIONS'])
@site_required('api')
def api_modules():
    if request.method == 'OPTIONS':
        return ('', 204)
    return jsonify({
        'ok': True,
        'modules': [{'key': key, 'name': label} for key, label in MODULES],
    })


@app.route('/v1/commands', methods=['GET', 'OPTIONS'])
@site_required('api')
def api_commands():
    if request.method == 'OPTIONS':
        return ('', 204)
    return jsonify({'ok': True, 'commands': PUBLIC_COMMANDS})


@app.route('/openapi.json', methods=['GET', 'OPTIONS'])
@site_required('api')
def api_openapi():
    if request.method == 'OPTIONS':
        return ('', 204)
    return jsonify({
        'openapi': '3.0.3',
        'info': {
            'title': 'Modu API',
            'version': '1.0.0',
            'description': 'Modu 공개 API. 조회는 GET, 기능 요청은 POST /v1/feature-requests.',
        },
        'servers': [{'url': URLS['api']}],
        'paths': {
            '/health': {
                'get': {
                    'summary': '생존 확인',
                    'responses': {'200': {'description': '{ ok: true }'}},
                }
            },
            '/v1/info': {
                'get': {
                    'summary': '서비스 정보',
                    'responses': {'200': {'description': '이름, 주소, 기능, 초대'}},
                }
            },
            '/v1/status': {
                'get': {
                    'summary': '홈페이지·저장소·봇 상태',
                    'responses': {'200': {'description': 'ok, web, database, bot, guilds, members'}},
                }
            },
            '/v1/invite': {
                'get': {
                    'summary': '초대 주소',
                    'responses': {'200': {'description': 'url, discord'}},
                }
            },
            '/v1/modules': {
                'get': {
                    'summary': '기능 목록',
                    'responses': {'200': {'description': 'modules[]'}},
                }
            },
            '/v1/commands': {
                'get': {
                    'summary': '명령어 목록',
                    'responses': {'200': {'description': 'commands[]'}},
                }
            },
            '/v1/feature-requests': {
                'post': {
                    'summary': '기능 요청 제출',
                    'responses': {
                        '201': {'description': '{ ok, id }'},
                        '400': {'description': 'validation error'},
                    },
                }
            },
        },
    })


if __name__ == '__main__':
    app.run(host=WEB_HOST, port=WEB_PORT, debug=False)
