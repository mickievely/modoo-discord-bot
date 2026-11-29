# Dicoall (kr.dicoall.com/bot) — Modu 노출

**별도 “봇 등록” 폼은 없습니다.** 한국 디스코드 서버에 Modu가 추가되면 Dicoall이 사용 통계로 **봇 목록에 자동 반영**합니다.

## 지금 할 일 (봇 목록 = 자동 집계)

Dicoall은 **디코올 봇이 들어가 있는 서버**를 스캔해, 그 안의 봇 사용 수로 순위를 만듭니다.  
Modu만 많이 깔아도 **디코올 봇이 없는 서버는 카운트되지 않습니다.**

1. Modu가 있는 서버(관리자)마다 **Dicoall 봇 초대**  
   `https://discord.com/oauth2/authorize?client_id=903541413298450462&permissions=2147485696&scope=bot%20applications.commands`
2. [kr.dicoall.com](https://kr.dicoall.com/) → **서버 추가** (Discord 로그인) → Modu·Dicoall 둘 다 있는 서버 선택 → 소개·상세 작성 후 공개
3. 해당 서버에서 Dicoall **`/up`** (1시간마다)
4. 목표 URL: `https://kr.dicoall.com/bot/1569220737837961350` (서버 집계 전이면 `/bot`으로 리다이렉트)

**현실 체크:** 봇 목록 하위권도 **수천 서버** 기준입니다. 공식·테스트 서버를 디코올에 등록하고 Modu 초대를 늘리면 서버 상세의 「사용 봇」에 먼저 보이고, 집계가 쌓이면 전역 봇 목록 URL이 열립니다.

## 리스트에 보일 때 쓸 소개 (복붙용)

- 이름: Modu (모두의 봇)
- 초대: https://moduly.dev/bot
- 웹: https://moduly.dev
- Git: https://github.com/mickievely/modoo-discord-bot
- 성격: **관리 · 유틸리티** (티켓·인증·역할·로그·제재·건의·웹 대시보드, 무료)
- 상세 설명: `koreanbots-description.md`