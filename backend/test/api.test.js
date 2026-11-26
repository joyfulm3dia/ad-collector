const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../app');
const { fakeSheet, sheetRow, fakeNotion, notionPage } = require('./helpers');

const silent = { warn() {}, error() {}, log() {} };
const T1 = '2026-10-20T01:00:00.000Z';
const T2 = '2026-10-20T02:00:00.000Z';
const T3 = '2026-10-20T03:00:00.000Z';

// 서버를 임시 포트에 띄워 실제 HTTP 로 호출한다.
async function withServer({ sheet = fakeSheet(), notion = fakeNotion(), writeLimit } = {}, fn) {
  const app = createApp({
    getSheet: async () => sheet,
    notion,
    notionDbId: 'db-1',
    log: silent,
    writeLimit,
  });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
  };
  try { await fn({ call, sheet, notion }); } finally { server.close(); }
}

const goodBody = (over = {}) => ({
  title: '새 광고', content: '내용입니다', author: '김집사', category: '광고', location: '', eventDate: T3, ...over,
});

test('GET /health: 인증·외부 호출 없이 바로 ok', async () => {
  await withServer({}, async ({ call }) => {
    const r = await call('GET', '/health');
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, true);
  });
});

test('GET /api/ads: 행 번호를 id 로, 제목·내용이 모두 빈 행은 제외', async () => {
  const sheet = fakeSheet([sheetRow('A', T1), sheetRow('', T2, { 내용: '' }), sheetRow('C', T3)]);
  await withServer({ sheet }, async ({ call }) => {
    const r = await call('GET', '/api/ads');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data.map((a) => [a.id, a.title]), [[2, 'A'], [4, 'C']]);
  });
});

test('GET /api/ads: 시트가 실패하면 500 JSON (내부 오류 문구는 노출하지 않음)', async () => {
  const sheet = fakeSheet(); sheet.failNext = true;
  await withServer({ sheet }, async ({ call }) => {
    const r = await call('GET', '/api/ads');
    assert.equal(r.status, 500);
    assert.equal(r.body.success, false);
    assert.equal(JSON.stringify(r.body).includes('sheets down'), false);
  });
});

test('POST: 잘못된 입력은 400 이고 시트·Notion 에 아무것도 쓰지 않는다', async () => {
  await withServer({}, async ({ call, sheet, notion }) => {
    const r = await call('POST', '/api/ads', goodBody({ title: '' }));
    assert.equal(r.status, 400);
    assert.equal(sheet.rows.length, 0);
    assert.equal(notion.calls.create.length, 0);
  });
});

test('POST: 깨진 JSON 도 HTML 오류 페이지가 아니라 400 JSON', async () => {
  await withServer({}, async ({ call }) => {
    const r = await call('POST', '/api/ads', '{ not json');
    assert.equal(r.status, 400);
    assert.equal(r.body.success, false);
  });
});

test('POST: 정상 등록 — 시트에 쓰고 Notion 에도 백업, 공백은 다듬는다', async () => {
  await withServer({}, async ({ call, sheet, notion }) => {
    const r = await call('POST', '/api/ads', goodBody({ title: '  새 광고  ' }));
    assert.equal(r.status, 200);
    assert.equal(r.body.success, true);
    assert.equal(r.body.notionSynced, true);
    assert.equal(sheet.rows.length, 1);
    assert.equal(sheet.rows[0].get('제목'), '새 광고');
    assert.equal(notion.calls.create.length, 1);
  });
});

test('POST: Notion 이 죽어도 등록은 성공(중복 등록 방지) — notionSynced=false', async () => {
  await withServer({ notion: fakeNotion({ failAll: true }) }, async ({ call, sheet }) => {
    const r = await call('POST', '/api/ads', goodBody());
    assert.equal(r.status, 200);
    assert.equal(r.body.success, true);
    assert.equal(r.body.notionSynced, false);
    assert.equal(sheet.rows.length, 1);
  });
});

test('POST: 시트 저장이 실패하면 500 이고 Notion 에는 쓰지 않는다', async () => {
  const sheet = fakeSheet(); sheet.failNext = true;
  await withServer({ sheet }, async ({ call, notion }) => {
    const r = await call('POST', '/api/ads', goodBody());
    assert.equal(r.status, 500);
    assert.equal(notion.calls.create.length, 0);
  });
});

test('PUT: regDate 로 대상을 확인해 수정하고 Notion 에도 반영', async () => {
  const sheet = fakeSheet([sheetRow('A', T1), sheetRow('B', T2)]);
  const notion = fakeNotion({ pages: [notionPage('np-B', 'B', T2)] });
  await withServer({ sheet, notion }, async ({ call }) => {
    const r = await call('PUT', '/api/ads/3', goodBody({ title: 'B 수정', regDate: T2 }));
    assert.equal(r.status, 200);
    assert.equal(sheet.rows[1].get('제목'), 'B 수정');
    assert.equal(sheet.rows[0].get('제목'), 'A');
    assert.equal(notion.calls.update[0].page_id, 'np-B');
    assert.equal(r.body.notionSynced, true);
  });
});

test('DELETE: 시트 행을 지우고 Notion 페이지는 휴지통으로', async () => {
  const sheet = fakeSheet([sheetRow('A', T1), sheetRow('B', T2)]);
  const notion = fakeNotion({ pages: [notionPage('np-A', 'A', T1)] });
  await withServer({ sheet, notion }, async ({ call }) => {
    const r = await call('DELETE', `/api/ads/2?regDate=${encodeURIComponent(T1)}`);
    assert.equal(r.status, 200);
    assert.deepEqual(sheet.rows.map((x) => x.get('제목')), ['B']);
    assert.deepEqual(notion.calls.update[0], { page_id: 'np-A', in_trash: true });
  });
});

test('동시 접속: 목록을 본 뒤 다른 사람이 위쪽 글을 지워도, 내가 고른 글만 지워진다', async () => {
  const T4 = '2026-10-20T04:00:00.000Z';
  const sheet = fakeSheet([sheetRow('A', T1), sheetRow('B', T2), sheetRow('C', T3), sheetRow('D', T4)]);
  await withServer({ sheet }, async ({ call }) => {
    const list = (await call('GET', '/api/ads')).body.data;
    const c = list.find((a) => a.title === 'C'); // 화면에는 id=4 로 보임
    // 다른 사람이 A 를 먼저 삭제 → 시트에서 C 는 3행, D 는 4행으로 당겨진다(낡은 id=4 는 이제 D 를 가리킴)
    await call('DELETE', `/api/ads/${list[0].id}?regDate=${encodeURIComponent(list[0].regDate)}`);
    // 내가 (낡은 id=4 로) C 삭제 요청
    const r = await call('DELETE', `/api/ads/${c.id}?regDate=${encodeURIComponent(c.regDate)}`);
    assert.equal(r.status, 200);
    assert.deepEqual(sheet.rows.map((x) => x.get('제목')), ['B', 'D']); // C 만 사라지고 D 는 무사
  });
});

test('동시 접속: 이미 지워진 글을 지우려 하면 404 — 엉뚱한 행을 지우지 않는다', async () => {
  const sheet = fakeSheet([sheetRow('A', T1), sheetRow('B', T2)]);
  await withServer({ sheet }, async ({ call }) => {
    await call('DELETE', `/api/ads/2?regDate=${encodeURIComponent(T1)}`); // A 삭제됨
    const r = await call('DELETE', `/api/ads/2?regDate=${encodeURIComponent(T1)}`); // 같은 요청 재시도
    assert.equal(r.status, 404);
    assert.deepEqual(sheet.rows.map((x) => x.get('제목')), ['B']);
  });
});

test('regDate 없이 온 구버전 요청은 행 번호로만 처리(하위 호환)', async () => {
  const sheet = fakeSheet([sheetRow('A', T1), sheetRow('B', T2)]);
  await withServer({ sheet }, async ({ call }) => {
    const r = await call('DELETE', '/api/ads/3');
    assert.equal(r.status, 200);
    assert.deepEqual(sheet.rows.map((x) => x.get('제목')), ['A']);
  });
});

test('쓰기 요청이 한도를 넘으면 429, 조회는 영향 없음', async () => {
  await withServer({ writeLimit: { windowMs: 60000, max: 2 } }, async ({ call }) => {
    assert.equal((await call('POST', '/api/ads', goodBody())).status, 200);
    assert.equal((await call('POST', '/api/ads', goodBody())).status, 200);
    assert.equal((await call('POST', '/api/ads', goodBody())).status, 429);
    assert.equal((await call('GET', '/api/ads')).status, 200);
  });
});

test('CORS: 운영 도메인·로컬 개발 주소는 허용, 모르는 도메인은 헤더 없음', async () => {
  await withServer({}, async ({ call }) => {
    const ok = await call('GET', '/health', undefined, { Origin: 'https://joyfulschedule.vercel.app' });
    assert.equal(ok.headers.get('access-control-allow-origin'), 'https://joyfulschedule.vercel.app');
    const dev = await call('GET', '/health', undefined, { Origin: 'http://localhost:5173' });
    assert.equal(dev.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    const bad = await call('GET', '/health', undefined, { Origin: 'https://evil.example' });
    assert.equal(bad.headers.get('access-control-allow-origin'), null);
  });
});
