require('dotenv').config();
const { Client } = require('@notionhq/client');
const { createApp } = require('./app');
const { createSheetProvider } = require('./lib/googleSheet');
const { missingEnv } = require('./lib/env');

const PORT = process.env.PORT || 5001;

// 설정이 빠진 채로 뜨면 요청마다 이유 모를 500 이 나므로, 시작할 때 빠진 "이름"을 바로 알려 준다.
// (서비스를 죽이지는 않는다 — 값은 로그에 절대 찍지 않는다.)
const missing = missingEnv();
if (missing.length) {
  console.warn(`⚠️  설정되지 않은 환경변수: ${missing.join(', ')}`);
}

const sheets = createSheetProvider({
  sheetId: process.env.GOOGLE_SHEET_ID,
  email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
  privateKey: process.env.GOOGLE_PRIVATE_KEY,
});

const app = createApp({
  getSheet: sheets.getSheet,
  resetSheet: sheets.reset,
  notion: new Client({ auth: process.env.NOTION_TOKEN }),
  notionDbId: process.env.NOTION_DB_ID,
  extraOrigins: (process.env.CORS_EXTRA_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
});

const server = app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

// 예상 못 한 비동기 오류 하나에 서비스 전체가 죽지 않게 기록만 남긴다.
process.on('unhandledRejection', (reason) => console.error('Unhandled rejection:', reason));

// 배포(Render 가 SIGTERM 을 보냄) 때 처리 중인 요청을 마무리하고 내려간다.
process.on('SIGTERM', () => {
  console.log('SIGTERM: 서버를 정리하고 종료합니다.');
  server.close(() => process.exit(0));
});
