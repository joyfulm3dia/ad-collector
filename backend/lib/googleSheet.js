const { GoogleSpreadsheet } = require('google-spreadsheet');
const { JWT } = require('google-auth-library');

// 첫 번째 시트를 돌려주는 함수를 만든다.
// 예전에는 요청마다 loadInfo()(시트 메타데이터 조회)를 새로 했는데, 그건 Google API 호출 한도만
// 갉아먹는다. 시트 객체는 잠깐(ttl) 재사용하고, 오류가 나면 바로 버려서 다음 요청에 새로 연결한다.
// 행 데이터(getRows)는 캐시하지 않는다 — 항상 최신.
function createSheetProvider({ sheetId, email, privateKey, ttlMs = 5 * 60 * 1000, now = Date.now }) {
  const auth = new JWT({
    email,
    key: privateKey?.replace(/\\n/g, '\n'),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });

  let cached = null; // { sheet, expiresAt }

  async function getSheet() {
    if (cached && cached.expiresAt > now()) return cached.sheet;
    const doc = new GoogleSpreadsheet(sheetId, auth);
    await doc.loadInfo();
    const sheet = doc.sheetsByIndex[0];
    cached = { sheet, expiresAt: now() + ttlMs };
    return sheet;
  }

  function reset() {
    cached = null;
  }

  return { getSheet, reset };
}

module.exports = { createSheetProvider };
