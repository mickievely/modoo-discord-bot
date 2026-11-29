# 모두의 봇 (modoo-discord-bot)

무료 멀티서버 Discord 통합 관리 봇 + Flask 웹 대시보드.

**라이선스:** 저장소는 공개되어 있으나 **오픈소스가 아닙니다**. 독점 라이선스 — 자세한 내용은 [LICENSE](./LICENSE).

- 봇 초대: https://moduly.dev/bot
- 대시보드: https://dash.moduly.dev

## 아키텍처

| 구성 | 기술 | 포트 | 실행 위치 |
|------|------|------|-----------|
| Discord 봇 | Node.js + discord.js + Prisma | 내부 `8743` only | SSH `192.168.0.99` |
| 웹 대시보드 | Python Flask + Gunicorn | `8742` | SSH `192.168.0.99` |
| DB | PostgreSQL 16 | `5432` localhost | SSH `192.168.0.99` |

포트 `8742` / `8743` 은 기존 서비스와 겹치지 않도록 선택했습니다.

## 기능

- 티켓 / 인증 / 환영·퇴장 / 자동역할 / 제재 / 로그 / 건의
- 서버별(`guild_id`) 완전 격리
- Discord Components V2 UI
- Discord OAuth2 대시보드
- 대시보드 설정 변경 시 봇 캐시 즉시 무효화

## Discord Developer Portal 설정

1. https://discord.com/developers/applications 접속
2. New Application 생성
3. Bot 메뉴에서 봇 생성 → Reset Token → 토큰을 `.env`의 `DISCORD_TOKEN`에 저장
4. Privileged Gateway Intents 켜기: **Server Members Intent**, **Message Content Intent**
5. OAuth2 → Client ID / Client Secret 복사
6. OAuth2 Redirects에 추가: `http://192.168.0.99:8742/auth/callback`
7. OAuth2 URL Generator에서 `bot` + `applications.commands` 스코프로 초대

## 서버 배포 (192.168.0.99)

```bash
# 코드 배치
cd /home/server
git clone https://github.com/mickievely/modoo-discord-bot.git
cd modoo-discord-bot
cp .env.example .env
# .env 값 채우기 (토큰/시크릿은 채팅에 붙여넣지 말 것)

bash deploy/setup-server.sh
npm run register-commands

sudo cp deploy/modoo-bot.service /etc/systemd/system/
sudo cp deploy/modoo-web.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now modoo-bot modoo-web
```

공개 주소 (Cloudflare Tunnel):

- https://moduly.dev 홈
- https://dash.moduly.dev 대시보드
- https://api.moduly.dev API
- https://docs.moduly.dev 문서
- https://status.moduly.dev 상태

OAuth Redirect: `https://dash.moduly.dev/auth/callback`

LAN 점검: `http://192.168.0.99:8742`

## 로컬 개발

Windows에서는 DB가 서버 localhost 전용이라, 코드 수정 후 GitHub push → 서버 pull 방식이 기본입니다.

## 보안

- `.env` 는 Git에 포함되지 않습니다
- 봇 토큰 / OAuth secret / DB 비밀번호는 서버 `.env`에만 보관
- Flask CSRF + 세션 쿠키 HttpOnly
- 대시보드 설정 변경은 Discord Manage Guild / Administrator 권한 서버만 가능
