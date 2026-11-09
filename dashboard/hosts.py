PUBLIC_DOMAIN = 'moduly.dev'

SITES = {
    'home': {'moduly.dev', 'www.moduly.dev'},
    'dash': {'dash.moduly.dev', '192.168.0.99', '127.0.0.1', 'localhost'},
    'api': {'api.moduly.dev'},
    'docs': {'docs.moduly.dev'},
    'status': {'status.moduly.dev'},
}

URLS = {
    'home': 'https://moduly.dev',
    'dash': 'https://dash.moduly.dev',
    'api': 'https://api.moduly.dev',
    'docs': 'https://docs.moduly.dev',
    'status': 'https://status.moduly.dev',
}


def resolve_site(host):
    hostname = (host or '').split(':')[0].lower()
    for site, names in SITES.items():
        if hostname in names:
            return site
    return 'home'
