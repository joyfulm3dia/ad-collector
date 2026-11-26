# ad-collector

Joyful 교회 내부용 광고/행사 수집기. 담당자가 제목·작성자·카테고리·장소·일시·내용을 입력하면
**Google 스프레드시트**(원본)와 **Notion 데이터베이스**(백업)에 기록되고, 대시보드에서
이번 주 기준으로 카테고리·부서별로 모아서 보여준다.

## 구조

| 위치 | 내용 |
|---|---|
| `backend/` | Node.js + Express 5. `app.js`(API 본체, 외부 서비스를 주입받음) · `server.js`(실제 연결·기동) · `lib/`(검증·Notion 동기화·시트 연결·속도 제한 등) |
| `frontend/` | React + TypeScript + Vite. `App.tsx`(화면) · `api.ts`(서버 호출) · `schedule.ts`(이번 주 분류 로직) · `AdCard.tsx` |
| `.github/workflows/ci.yml` | main 푸시·PR 마다 백엔드 테스트, 프론트 린트·테스트·빌드 |

## 배포

- 백엔드: Render (`ad-collector-backend.onrender.com`)
- 프론트: Vercel (`joyfulschedule.vercel.app`, `ad-collector.vercel.app`)
- GitHub `main` 에 올리면 두 플랫폼이 자동 배포하는 구조다. **즉 `main` 에 올리면 운영 서비스가 바로 바뀐다.**
  CI 가 실패해도 배포 자체는 막지 않으므로, 막고 싶다면 Render 의 *Auto-Deploy → After CI Checks Pass*,
  Vercel 의 *Deployment Checks* 를 대시보드에서 켠다.

## 로컬 개발

```sh
# 백엔드
cd backend
cp .env.example .env     # 실제 Google/Notion 값으로 채워야 실제 시트에 연결됨
npm install
npm start                # http://localhost:5001  (설정이 빠진 변수가 있으면 시작 시 이름만 경고)
npm test                 # 자격증명 없이 실행됨(가짜 시트·가짜 Notion 사용)

# 프론트엔드
cd frontend
npm install
npm run dev              # http://localhost:5173  — 기본값은 운영 백엔드를 바라봄
```

로컬 백엔드로 보려면 `frontend/.env` 에 `VITE_API_URL=http://localhost:5001` (예시: `frontend/.env.example`).
백엔드는 `localhost:5173` 을 기본 허용한다. 다른 주소(예: 새 Vercel 프리뷰 URL)는 백엔드 `.env` 의
`CORS_EXTRA_ORIGINS` 에 쉼표로 구분해 추가한다.

## API

| 메서드·경로 | 설명 |
|---|---|
| `GET /health` | 외부 호출 없는 상태 확인 (모니터링·슬립 방지 핑용) |
| `GET /api/ads` | 목록. 각 글의 `id` 는 시트의 행 번호 |
| `POST /api/ads` | 등록. 입력 검증(필수값·길이·카테고리·날짜) 실패 시 400 |
| `PUT /api/ads/:id` | 수정. 본문에 `regDate`(기록 일시) 포함 |
| `DELETE /api/ads/:id?regDate=…` | 삭제 |

쓰기 요청(POST/PUT/DELETE)은 IP 당 분당 30회로 제한된다(초과 시 429).

### 수정·삭제가 "맞는 글"을 가리키는 방식

행 번호만으로는, 목록을 보는 사이 다른 사람이 위쪽 글을 지우면 번호가 밀려 **엉뚱한 글이 지워진다**.
그래서 수정·삭제 때 화면이 알던 `regDate`(밀리초 단위 ISO 문자열이라 글마다 사실상 고유)를 같이 보내고,
서버(`lib/locateRow.js`)는 그 기록 일시를 가진 행을 찾는다. 이미 지워졌거나 바뀐 글이면 404 로 응답하고
화면은 목록을 새로고침한다. `regDate` 없이 온 요청(구버전 화면, 기록 일시가 빈 수기 입력 행)은 행 번호로만 처리한다.

### Notion 백업 동기화

시트가 원본이고 Notion 은 백업이다. 그래서 **Notion 이 실패해도 등록·수정·삭제는 성공**으로 처리한다
(응답의 `notionSynced: false`, 서버 로그에 경고). 이렇게 해야 "화면엔 오류인데 시트엔 저장됨 → 재시도로 중복 등록"이 생기지 않는다.

- 등록: Notion 페이지 생성 (내용이 2000자를 넘으면 나눠 저장, 작성자의 쉼표는 전각으로 치환)
- 수정·삭제: 시트와 Notion 을 잇는 ID 칸이 없으므로 **제목이 같고 기록 일시가 1분 이내인 페이지가 정확히 한 건일 때만**
  같은 글로 보고 갱신/휴지통 이동한다. 0건·2건 이상이면 아무것도 건드리지 않고 경고만 남긴다.
  (삭제는 영구 삭제가 아니라 Notion 휴지통 — 복구 가능)
- 시트에서 직접 손으로 적은 행처럼 Notion 에 대응 페이지가 없는 글은 건너뛴다.

## 운영 팁

- **첫 접속이 느리다면 Render 무료 플랜 슬립 때문이다.** 한동안 요청이 없으면 서버가 잠들어 첫 요청이 최대 1분 걸린다.
  화면에 안내 문구가 뜨도록 해 두었고, 근본적으로는 외부 모니터링 서비스(UptimeRobot 등)로
  `https://ad-collector-backend.onrender.com/health` 를 5~10분마다 핑하면 깨어 있게 유지되고 장애 알림도 받을 수 있다.
- 서버 오류는 Render 로그에 남는다(`Error fetching ads` 등). 시작 로그의 `설정되지 않은 환경변수` 경고는
  Render 환경변수 누락을 가리킨다.

## 알려진 제약 / 남은 과제

- **API 에 로그인/인증이 없다.** 주소만 알면 누구나 등록·수정·삭제를 호출할 수 있다. 속도 제한은 대량 호출을 늦출 뿐 막지는 못한다.
  참고로 "공유 비밀키를 헤더로 보내는" 방식은 비밀키가 프론트 번들(공개 JS)에 들어가므로 실질적 보호가 되지 않는다.
  제대로 막으려면 사용자가 입력하는 **관리자 비밀번호(PIN)** 나 로그인이 필요하다 — 사용 방식에 대한 결정이 필요한 과제.
- 시트가 실질 DB 라서 글이 수천 건 쌓이면 조회가 느려진다(매 조회가 전체 행을 읽음). 오래된 글을 다른 시트로 보관하는 정리 절차 권장.
- 시트·Notion 실서비스와의 연동은 자동 테스트가 불가능하다(자격증명 필요). 코드 동작은 가짜 시트·가짜 Notion 으로 검증했고,
  실제 연동은 배포 후 등록 → 수정 → 삭제를 한 번씩 눌러 Notion 반영까지 확인할 것.
