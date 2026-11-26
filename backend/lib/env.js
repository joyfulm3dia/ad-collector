// 서버가 동작하려면 필요한 환경변수 목록. (값 자체는 절대 로그에 찍지 않는다 — 이름만 다룬다)
const REQUIRED_ENV = [
  'GOOGLE_SHEET_ID',
  'GOOGLE_SERVICE_ACCOUNT_EMAIL',
  'GOOGLE_PRIVATE_KEY',
  'NOTION_TOKEN',
  'NOTION_DB_ID',
];

function missingEnv(env = process.env) {
  return REQUIRED_ENV.filter((name) => !env[name] || String(env[name]).trim() === '');
}

module.exports = { REQUIRED_ENV, missingEnv };
