const test = require('node:test');
const assert = require('node:assert/strict');
const {
  toRichText,
  buildProperties,
  findPageId,
  syncCreate,
  syncUpdate,
  syncDelete,
} = require('../lib/notionSync');
const { fakeNotion, notionPage } = require('./helpers');

const DB = 'db-1';
const silent = { warn() {}, error() {} };

const ad = {
  title: '청년부 수련회',
  content: '내용',
  author: '홍길동',
  category: '부서별 행사일정',
  location: '본당',
  eventDate: '2026-10-25T09:00:00.000Z',
};
const REG = '2026-10-20T01:02:03.456Z';

const page = notionPage;

test('toRichText: 2000자 단위로 쪼갠다 (Notion 한 덩어리 한도)', () => {
  assert.deepEqual(toRichText(''), []);
  assert.equal(toRichText('a'.repeat(2000)).length, 1);
  const chunks = toRichText('a'.repeat(4500));
  assert.equal(chunks.length, 3);
  assert.equal(chunks.map((c) => c.text.content).join('').length, 4500);
  assert.ok(chunks.every((c) => c.text.content.length <= 2000));
});

test('buildProperties: 등록 시에는 날짜(기록 일시)를 넣고, 수정 시에는 뺀다', () => {
  const created = buildProperties(ad, { regDate: REG });
  assert.equal(created['날짜'].date.start, REG);
  assert.equal(created['행사 일자'].date.start, ad.eventDate);
  const edited = buildProperties(ad, {});
  assert.equal('날짜' in edited, false);
});

test('buildProperties: 작성자의 쉼표는 전각으로 바꾼다 (Notion 선택값 이름에 쉼표 불가)', () => {
  const props = buildProperties({ ...ad, author: '김집사, 박권사' }, {});
  assert.equal(props['작성자'].select.name, '김집사， 박권사');
});

test('findPageId: 제목이 같고 기록 일시가 1분 이내인 페이지 한 건만 돌려준다', async () => {
  const notion = fakeNotion({
    pages: [
      page('p-other-time', ad.title, '2026-11-01T00:00:00.000Z'),
      page('p-match', ad.title, '2026-10-20T01:02:03.000+00:00'),
      page('p-other-title', '다른 글', REG),
    ],
  });
  assert.equal(await findPageId(notion, DB, { title: ad.title, regDate: REG }), 'p-match');
});

test('findPageId: 후보가 없거나 둘 이상이면 건드리지 않는다(null)', async () => {
  const none = fakeNotion({ pages: [] });
  assert.equal(await findPageId(none, DB, { title: ad.title, regDate: REG }), null);

  const dup = fakeNotion({ pages: [page('a', ad.title, REG), page('b', ad.title, REG)] });
  assert.equal(await findPageId(dup, DB, { title: ad.title, regDate: REG }), null);
});

test('syncCreate: 행사 일자 속성이 거절되면 빼고 다시 시도한다', async () => {
  const notion = fakeNotion({ failCreateWithEventDate: true });
  const result = await syncCreate(notion, DB, ad, REG, silent);
  assert.equal(result.synced, true);
  assert.equal(notion.calls.create.length, 2);
  assert.equal('행사 일자' in notion.calls.create[1].properties, false);
});

test('syncCreate: Notion 이 완전히 실패해도 예외를 던지지 않는다', async () => {
  const result = await syncCreate(fakeNotion({ failAll: true }), DB, ad, REG, silent);
  assert.equal(result.synced, false);
});

test('syncUpdate: 수정 전 제목·기록일시로 찾아 새 내용으로 갱신한다', async () => {
  const notion = fakeNotion({ pages: [page('p1', '옛 제목', REG)] });
  const result = await syncUpdate(notion, DB, { title: '옛 제목', regDate: REG }, ad, silent);
  assert.equal(result.synced, true);
  assert.equal(notion.calls.update[0].page_id, 'p1');
  assert.equal(notion.calls.update[0].properties['제목'].title[0].text.content, ad.title);
});

test('syncUpdate: 대응 페이지를 못 찾으면 아무것도 바꾸지 않고 synced=false', async () => {
  const notion = fakeNotion({ pages: [] });
  const result = await syncUpdate(notion, DB, { title: '없는 글', regDate: REG }, ad, silent);
  assert.equal(result.synced, false);
  assert.equal(notion.calls.update.length, 0);
});

test('syncDelete: 대응 페이지를 휴지통으로 보낸다(영구 삭제 아님)', async () => {
  const notion = fakeNotion({ pages: [page('p1', ad.title, REG)] });
  const result = await syncDelete(notion, DB, { title: ad.title, regDate: REG }, silent);
  assert.equal(result.synced, true);
  assert.deepEqual(notion.calls.update[0], { page_id: 'p1', in_trash: true });
});

test('syncDelete: 후보가 둘 이상이면 어느 것도 지우지 않는다', async () => {
  const notion = fakeNotion({ pages: [page('a', ad.title, REG), page('b', ad.title, REG)] });
  const result = await syncDelete(notion, DB, { title: ad.title, regDate: REG }, silent);
  assert.equal(result.synced, false);
  assert.equal(notion.calls.update.length, 0);
});

test('Notion 설정이 없으면(NOTION_DB_ID 없음) 조용히 건너뛴다', async () => {
  const notion = fakeNotion();
  const result = await syncDelete(notion, undefined, { title: ad.title, regDate: REG }, silent);
  assert.equal(result.synced, false);
  assert.equal(notion.calls.query.length, 0);
});
