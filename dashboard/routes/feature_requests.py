import time
from functools import wraps
from uuid import uuid4

import requests
from flask import Blueprint, abort, flash, jsonify, redirect, render_template, request, session, url_for

from config import FEATURE_REQUEST_WEBHOOK_URL
from csrf import csrf_protect
from db import execute
from hosts import URLS, resolve_site

bp = Blueprint('feature_requests', __name__)

MAX_TITLE = 120
MAX_BODY = 4000
MAX_CONTACT = 120
RATE_LIMIT_SEC = 45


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


def _clip(text, limit):
    s = (text or '').strip()
    if len(s) > limit:
        return s[:limit]
    return s


def _user_from_session():
    user = session.get('user') or {}
    uid = user.get('id')
    if not uid:
        return None, None
    name = user.get('global_name') or user.get('username')
    return str(uid), name


def _rate_limited():
    last = session.get('_feature_request_at')
    now = time.time()
    if last and now - float(last) < RATE_LIMIT_SEC:
        return True
    session['_feature_request_at'] = now
    return False


def save_feature_request(title, body, contact=None, source='web'):
    discord_user_id, discord_username = _user_from_session()
    row_id = f'fr_{uuid4().hex}'
    execute(
        """
        INSERT INTO feature_requests
          (id, discord_user_id, discord_username, contact, title, body, status, source)
        VALUES (%s, %s, %s, %s, %s, %s, 'pending', %s)
        """,
        (
            row_id,
            discord_user_id,
            discord_username,
            _clip(contact, MAX_CONTACT) or None,
            _clip(title, MAX_TITLE),
            _clip(body, MAX_BODY),
            source,
        ),
    )
    _notify_webhook(row_id, title, body, contact, discord_user_id, discord_username, source)
    return row_id


def _notify_webhook(row_id, title, body, contact, discord_user_id, discord_username, source):
    url = (FEATURE_REQUEST_WEBHOOK_URL or '').strip()
    if not url:
        return
    who = discord_username or contact or '익명'
    if discord_user_id:
        who = f'{who} (`{discord_user_id}`)'
    content = body if len(body) <= 900 else body[:897] + '…'
    payload = {
        'username': 'Modu · 기능 요청',
        'embeds': [
            {
                'title': title[:256],
                'description': content,
                'color': 0x6C5CE7,
                'fields': [
                    {'name': '보낸 사람', 'value': who[:256], 'inline': True},
                    {'name': '경로', 'value': source, 'inline': True},
                    {'name': 'ID', 'value': row_id, 'inline': False},
                ],
            }
        ],
    }
    try:
        requests.post(url, json=payload, timeout=8)
    except requests.RequestException:
        pass


@bp.get('/features/request')
@site_required('home', 'docs')
def feature_request_page():
    user = session.get('user')
    return render_template(
        'feature_request.html',
        contact_prefill=user.get('username') if user else '',
        logged_in=bool(user),
    )


@bp.post('/features/request')
@site_required('home', 'docs')
def feature_request_submit():
    csrf_protect()
    if _rate_limited():
        flash('잠시 후에 다시 보내 주세요.', 'error')
        return redirect(url_for('feature_requests.feature_request_page'))
    title = _clip(request.form.get('title'), MAX_TITLE)
    body = _clip(request.form.get('body'), MAX_BODY)
    contact = _clip(request.form.get('contact'), MAX_CONTACT)
    if len(title) < 2 or len(body) < 8:
        flash('제목과 내용을 조금 더 적어 주세요.', 'error')
        return redirect(url_for('feature_requests.feature_request_page'))
    site = current_site()
    save_feature_request(title, body, contact=contact, source=site)
    flash('보내 주셔서 감사해요. 검토 후 반영 여부를 답변드릴 수 있어요.', 'ok')
    return redirect(url_for('feature_requests.feature_request_page'))


@bp.route('/v1/feature-requests', methods=['POST', 'OPTIONS'])
@site_required('api')
def api_feature_request():
    if request.method == 'OPTIONS':
        return ('', 204)
    data = request.get_json(silent=True) or {}
    title = _clip(data.get('title'), MAX_TITLE)
    body = _clip(data.get('body'), MAX_BODY)
    contact = _clip(data.get('contact'), MAX_CONTACT)
    discord_user_id = _clip(data.get('discordUserId'), 32)
    discord_username = _clip(data.get('discordUsername'), 64)
    if len(title) < 2 or len(body) < 8:
        return jsonify({'ok': False, 'error': 'title and body required'}), 400
    row_id = f'fr_{uuid4().hex}'
    execute(
        """
        INSERT INTO feature_requests
          (id, discord_user_id, discord_username, contact, title, body, status, source)
        VALUES (%s, %s, %s, %s, %s, %s, 'pending', 'api')
        """,
        (
            row_id,
            discord_user_id or None,
            discord_username or None,
            contact or None,
            title,
            body,
        ),
    )
    _notify_webhook(row_id, title, body, contact, discord_user_id, discord_username, 'api')
    return jsonify({'ok': True, 'id': row_id, 'featureRequestUrl': URLS['home'] + '/features/request'}), 201