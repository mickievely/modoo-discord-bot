import hmac

from flask import abort, request, session

from auth_discord import new_state


def ensure_csrf():
    if not session.get('_csrf'):
        session['_csrf'] = new_state()
    return session['_csrf']


def csrf_protect():
    token = session.get('_csrf')
    sent = request.form.get('_csrf') or request.headers.get('X-CSRF-Token')
    if not token or not sent or not hmac.compare_digest(token, sent):
        abort(400, 'CSRF validation failed')