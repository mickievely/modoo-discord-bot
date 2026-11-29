#!/usr/bin/env bash
# Modu systemd 유닛 재시작 (sudo 없이: main 프로세스 종료 → Restart=always)
set -euo pipefail
ROOT="/home/server/modoo-discord-bot"

pkill -f "${ROOT}/dashboard/.venv/bin/gunicorn" 2>/dev/null || true

for d in /proc/[0-9]*; do
  [[ -e "$d/cwd" ]] || continue
  c=$(readlink -f "$d/cwd" 2>/dev/null) || continue
  [[ "$c" == "$ROOT" ]] || continue
  cmd=$(tr '\0' ' ' <"$d/cmdline" 2>/dev/null || true)
  if [[ "$cmd" == *node*src/index.js* ]]; then
    kill "$(basename "$d")" 2>/dev/null && echo "killed bot pid $(basename "$d")"
  fi
done

sleep 4
curl -sf "http://127.0.0.1:8742/health" >/dev/null && echo "web: ok" || echo "web: fail"
pgrep -af "$ROOT" | head -6