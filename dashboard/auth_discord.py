import secrets
from urllib.parse import urlencode

import requests

from config import (
    DISCORD_CLIENT_ID,
    DISCORD_CLIENT_SECRET,
    DISCORD_REDIRECT_URI,
)

API = 'https://discord.com/api/v10'
CDN = 'https://cdn.discordapp.com'
ADMINISTRATOR = 0x8
MANAGE_GUILD = 0x20


def oauth_url(state):
    params = {
        'client_id': DISCORD_CLIENT_ID,
        'redirect_uri': DISCORD_REDIRECT_URI,
        'response_type': 'code',
        'scope': 'identify guilds',
        'state': state,
        'prompt': 'none',
    }
    return f'https://discord.com/api/oauth2/authorize?{urlencode(params)}'


def exchange_code(code):
    data = {
        'client_id': DISCORD_CLIENT_ID,
        'client_secret': DISCORD_CLIENT_SECRET,
        'grant_type': 'authorization_code',
        'code': code,
        'redirect_uri': DISCORD_REDIRECT_URI,
    }
    headers = {'Content-Type': 'application/x-www-form-urlencoded'}
    res = requests.post(f'{API}/oauth2/token', data=data, headers=headers, timeout=20)
    res.raise_for_status()
    return res.json()


def fetch_user(access_token):
    res = requests.get(
        f'{API}/users/@me',
        headers={'Authorization': f'Bearer {access_token}'},
        timeout=20,
    )
    res.raise_for_status()
    return res.json()


def fetch_guilds(access_token):
    res = requests.get(
        f'{API}/users/@me/guilds',
        headers={'Authorization': f'Bearer {access_token}'},
        timeout=20,
    )
    res.raise_for_status()
    return res.json()


def can_manage(guild):
    perms = int(guild.get('permissions', 0))
    return bool(perms & ADMINISTRATOR) or bool(perms & MANAGE_GUILD) or guild.get('owner')


def manageable_guilds(access_token):
    guilds = fetch_guilds(access_token)
    return [g for g in guilds if can_manage(g)]


def avatar_url(user):
    if user.get('avatar'):
        return f"{CDN}/avatars/{user['id']}/{user['avatar']}.png?size=128"
    return f"{CDN}/embed/avatars/{int(user['id']) % 6}.png"


def new_state():
    return secrets.token_urlsafe(24)
