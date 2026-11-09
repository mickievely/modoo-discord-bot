#!/bin/bash
set -euo pipefail

APP_DIR=/home/server/modoo-discord-bot
REPO=https://github.com/mickievely/modoo-discord-bot.git

if [ ! -d "$APP_DIR/.git" ]; then
  git clone "$REPO" "$APP_DIR"
else
  cd "$APP_DIR"
  git pull --ff-only
fi

cd "$APP_DIR"
npm ci || npm install
npx prisma generate
npx prisma db push

cd "$APP_DIR/dashboard"
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt

mkdir -p /home/server/modoo-discord-bot/dashboard/flask_session

echo "Setup complete. Ensure .env exists, then:"
echo "  sudo cp deploy/modoo-bot.service /etc/systemd/system/"
echo "  sudo cp deploy/modoo-web.service /etc/systemd/system/"
echo "  sudo systemctl daemon-reload"
echo "  sudo systemctl enable --now modoo-bot modoo-web"
