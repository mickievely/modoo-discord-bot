#!/usr/bin/env bash
# 서버(192.168.0.99)에서: bundle fetch 후 npm·DB·슬래시·재시작
set -euo pipefail
ROOT="/home/server/modoo-discord-bot"
BUNDLE="${1:-/tmp/modoo-deploy.bundle}"

cd "$ROOT"
git fetch "$BUNDLE" main
git reset --hard FETCH_HEAD
npm ci
npm run db:push
npm run register-commands
if [[ -x "$ROOT/scripts/restart-modoo.sh" ]]; then
  "$ROOT/scripts/restart-modoo.sh"
else
  pkill -f "${ROOT}/dashboard/.venv/bin/gunicorn" 2>/dev/null || true
  for d in /proc/[0-9]*; do
    [[ -e "$d/cwd" ]] || continue
    c=$(readlink -f "$d/cwd" 2>/dev/null) || continue
    [[ "$c" == "$ROOT" ]] || continue
    cmd=$(tr '\0' ' ' <"$d/cmdline" 2>/dev/null || true)
    [[ "$cmd" == *node*src/index.js* ]] && kill "$(basename "$d")" 2>/dev/null || true
  done
  sleep 4
fi
echo "deploy done: $(git log -1 --oneline)"