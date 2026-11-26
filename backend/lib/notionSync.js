// Notion 백업 동기화.
//
// Google 스프레드시트가 원본(source of truth)이고 Notion 은 백업이다.
// 그래서 여기 함수들은 전부 "실패해도 예외를 던지지 않고 { synced: false } 를 돌려준다" —
// Notion 이 잠깐 아프다고 사용자의 등록·수정·삭제가 실패해서는 안 되기 때문.
//
// Sheet 행과 Notion 페이지를 잇는 ID 칸이 없으므로, 수정·삭제 때는
// "제목이 같고 기록 일시(날짜)가 1분 이내인 페이지가 정확히 한 건일 때만" 같은 글로 본다.
// 애매하면(0건·2건 이상) 아무것도 건드리지 않는다.

const NOTION_TEXT_LIMIT = 2000; // rich_text 한 덩어리의 최대 길이
const MATCH_WINDOW_MS = 60 * 1000;

const dataSourceIds = new Map(); // database_id -> data_source_id

function toRichText(text) {
  const s = String(text ?? '');
  const chunks = [];
  for (let i = 0; i < s.length; i += NOTION_TEXT_LIMIT) {
    chunks.push({ text: { content: s.slice(i, i + NOTION_TEXT_LIMIT) } });
  }
  return chunks;
}

// regDate 를 주면 '날짜'(기록 일시) 속성까지 넣는다(등록용). 수정 때는 기록 일시를 바꾸지 않는다.
function buildProperties(ad, { regDate } = {}) {
  const props = {
    제목: { title: toRichText(ad.title) },
    내용: { rich_text: toRichText(ad.content) },
    // Notion 선택값 이름에는 쉼표를 쓸 수 없다 → 전각 쉼표로 바꿔 거절당하지 않게 한다.
    작성자: { select: { name: String(ad.author).replace(/,/g, '，') } },
    카테고리: { multi_select: [{ name: ad.category }] },
    장소: { rich_text: toRichText(ad.location) },
  };
  if (regDate) props['날짜'] = { date: { start: regDate } };
  if (ad.eventDate) props['행사 일자'] = { date: { start: ad.eventDate } };
  return props;
}

async function getDataSourceId(notion, dbId) {
  if (dataSourceIds.has(dbId)) return dataSourceIds.get(dbId);
  const db = await notion.databases.retrieve({ database_id: dbId });
  const id = db.data_sources?.[0]?.id ?? null;
  if (id) dataSourceIds.set(dbId, id);
  return id;
}

async function findPageId(notion, dbId, { title, regDate }) {
  const dataSourceId = await getDataSourceId(notion, dbId);
  if (!dataSourceId) return null;

  const res = await notion.dataSources.query({
    data_source_id: dataSourceId,
    filter: { property: '제목', title: { equals: title } },
    page_size: 50,
  });

  const target = new Date(regDate).getTime();
  const matches = res.results.filter((p) => {
    const start = p.properties?.['날짜']?.date?.start;
    return start && Math.abs(new Date(start).getTime() - target) <= MATCH_WINDOW_MS;
  });
  return matches.length === 1 ? matches[0].id : null;
}

// '행사 일자' 속성이 Notion DB 에 없으면 거절되므로, 그때는 그 속성만 빼고 한 번 더 시도한다.
async function withEventDateFallback(properties, run) {
  try {
    return await run(properties);
  } catch (e) {
    if (!properties['행사 일자']) throw e;
    const { ['행사 일자']: _omit, ...rest } = properties;
    return run(rest);
  }
}

async function guarded(label, dbId, log, fn) {
  if (!dbId) return { synced: false, reason: 'not-configured' };
  try {
    return await fn();
  } catch (e) {
    log.warn(`Notion ${label} 실패(원본 Sheet 는 정상):`, e.message);
    return { synced: false, reason: 'error' };
  }
}

function syncCreate(notion, dbId, ad, regDate, log = console) {
  return guarded('등록', dbId, log, async () => {
    await withEventDateFallback(buildProperties(ad, { regDate }), (properties) =>
      notion.pages.create({ parent: { database_id: dbId }, properties })
    );
    return { synced: true };
  });
}

// before: 수정 전의 { title, regDate } — 페이지를 찾는 열쇠. after: 새 내용.
function syncUpdate(notion, dbId, before, after, log = console) {
  return guarded('수정', dbId, log, async () => {
    const pageId = await findPageId(notion, dbId, before);
    if (!pageId) {
      log.warn('Notion 수정 건너뜀: 대응하는 페이지를 하나로 특정하지 못함');
      return { synced: false, reason: 'no-unique-match' };
    }
    await withEventDateFallback(buildProperties(after), (properties) =>
      notion.pages.update({ page_id: pageId, properties })
    );
    return { synced: true };
  });
}

// 영구 삭제가 아니라 Notion 휴지통으로 보낸다(30일 내 복구 가능).
function syncDelete(notion, dbId, before, log = console) {
  return guarded('삭제', dbId, log, async () => {
    const pageId = await findPageId(notion, dbId, before);
    if (!pageId) {
      log.warn('Notion 삭제 건너뜀: 대응하는 페이지를 하나로 특정하지 못함');
      return { synced: false, reason: 'no-unique-match' };
    }
    await notion.pages.update({ page_id: pageId, in_trash: true });
    return { synced: true };
  });
}

module.exports = { toRichText, buildProperties, findPageId, syncCreate, syncUpdate, syncDelete };
