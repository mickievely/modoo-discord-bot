import hmac
from functools import wraps

from flask import (
    Flask,
    abort,
    flash,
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
from config import (
    BOT_INTERNAL_TOKEN,
    BOT_INTERNAL_URL,
    DISCORD_CLIENT_ID,
    FLASK_SECRET_KEY,
    MODULES,
    OWNER_DISCORD_IDS,
    SESSION_COOKIE_DOMAIN,
    SESSION_COOKIE_SECURE,
    WEB_HOST,
    WEB_PORT,
)
from db import execute, fetch_one
from hosts import URLS, resolve_site
from services import (
    bot_guild_ids,
    ensure_guild_row,
    get_modules,
    guild_stats,
    notify_bot_invalidate,
    set_module,
)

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


def csrf_protect():
    token = session.get('_csrf')
    sent = request.form.get('_csrf') or request.headers.get('X-CSRF-Token')
    if not token or not sent or not hmac.compare_digest(token, sent):
        abort(400, 'CSRF validation failed')


def ensure_csrf():
    if not session.get('_csrf'):
        session['_csrf'] = new_state()
    return session['_csrf']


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


@app.context_processor
def inject_globals():
    return {
        'csrf_token': ensure_csrf(),
        'current_user': session.get('user'),
        'modules_meta': MODULES,
        'site_urls': URLS,
        'current_site': current_site(),
        'bot_invite_url': (
            f'https://discord.com/oauth2/authorize?client_id={DISCORD_CLIENT_ID}'
            f'&permissions=8&scope=bot%20applications.commands'
        ),
    }


def service_status():
    checks = {'web': True, 'database': False, 'bot': False}
    try:
        fetch_one('SELECT 1 AS ok')
        checks['database'] = True
    except Exception:
        checks['database'] = False
    try:
        import requests

        res = requests.get(
            f'{BOT_INTERNAL_URL}/health',
            headers={'X-Internal-Token': BOT_INTERNAL_TOKEN},
            timeout=2,
        )
        checks['bot'] = res.ok
    except Exception:
        checks['bot'] = False
    checks['ok'] = all(checks.values())
    return checks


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
        return {
            'ok': True,
            'service': 'moduly-api',
            'docs': URLS['docs'],
            'endpoints': ['/health', '/v1/status', '/v1/info'],
        }
    if session.get('user'):
        return redirect(url_for('servers'))
    return render_template('index.html')


@app.get('/login')
def login():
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
    joined = bot_guild_ids()
    for g in guilds:
        g['bot_joined'] = g['id'] in joined
    return render_template('servers.html', guilds=guilds)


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
    return render_template(
        'server.html',
        guild=guild,
        modules=modules,
        stats=stats,
        welcome=welcome,
        logs=logs,
        verify=verify,
        moderation=moderation,
        bot_joined=guild_id in bot_guild_ids(),
    )


@app.post('/servers/<guild_id>/modules')
@login_required
def update_modules(guild_id):
    require_guild_access(guild_id)
    csrf_protect()
    for key, _ in MODULES:
        enabled = request.form.get(f'module_{key}') == 'on'
        set_module(guild_id, key, enabled)
    flash('모듈 설정이 저장되었습니다.', 'ok')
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
    flash('로그 설정이 저장되었습니다.', 'ok')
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


@app.get('/health')
def health():
    return {'ok': True}


@app.get('/v1/status')
@site_required('api', 'status')
def api_status():
    return service_status()


@app.get('/v1/info')
@site_required('api')
def api_info():
    return {
        'name': 'Modu Bot',
        'domain': 'moduly.dev',
        'sites': URLS,
        'modules': [key for key, _ in MODULES],
        'free': True,
    }


if __name__ == '__main__':
    app.run(host=WEB_HOST, port=WEB_PORT, debug=False)
