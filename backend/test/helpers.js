// 테스트용 가짜 Google 시트 / 가짜 Notion — 실제 자격증명 없이 서버 로직을 검증하기 위함.

// 시트 한 행. rowNumber 는 실제 시트처럼 "A1 행 번호"(헤더가 1행이라 데이터는 2행부터).
function makeRow(sheet, data) {
  return {
    rowNumber: 0,
    _d: { ...data },
    toObject() { return { ...this._d }; },
    get(key) { return this._d[key]; },
    assign(obj) { Object.assign(this._d, obj); },
    async save() { sheet.saved.push(this); },
    async delete() {
      sheet.rows.splice(sheet.rows.indexOf(this), 1);
      sheet.renumber(); // 실제 시트처럼 아래 행들의 번호가 당겨진다
    },
  };
}

function fakeSheet(initialRows = []) {
  const sheet = {
    rows: [],
    saved: [],
    failNext: false,
    renumber() { this.rows.forEach((r, i) => { r.rowNumber = i + 2; }); },
    async getRows() {
      if (this.failNext) throw new Error('sheets down');
      return [...this.rows];
    },
    async addRow(data) {
      if (this.failNext) throw new Error('sheets down');
      this.rows.push(makeRow(this, data));
      this.renumber();
    },
  };
  initialRows.forEach((d) => sheet.rows.push(makeRow(sheet, d)));
  sheet.renumber();
  return sheet;
}

const sheetRow = (title, regDate, extra = {}) => ({
  날짜: regDate,
  제목: title,
  내용: `${title} 내용`,
  작성자: '홍길동',
  카테고리: '광고',
  장소: '',
  '행사 일자': regDate,
  ...extra,
});

const notionPage = (id, title, regDate) => ({
  id,
  properties: { 날짜: { date: { start: regDate } }, 제목: { title: [{ plain_text: title }] } },
});

// 필요한 부분만 흉내 낸 Notion 클라이언트
function fakeNotion({ pages = [], failCreateWithEventDate = false, failAll = false } = {}) {
  const calls = { create: [], update: [], query: [] };
  return {
    calls,
    databases: { retrieve: async () => ({ data_sources: [{ id: 'ds-1' }] }) },
    dataSources: {
      query: async (args) => {
        calls.query.push(args);
        const wanted = args.filter?.title?.equals;
        return { results: pages.filter((p) => p.properties.제목.title[0].plain_text === wanted), has_more: false };
      },
    },
    pages: {
      create: async (args) => {
        calls.create.push(args);
        if (failAll) throw new Error('notion down');
        if (failCreateWithEventDate && args.properties['행사 일자']) throw new Error('no such property');
        return { id: 'new-page' };
      },
      update: async (args) => {
        calls.update.push(args);
        if (failAll) throw new Error('notion down');
        return { id: args.page_id };
      },
    },
  };
}

module.exports = { fakeSheet, sheetRow, fakeNotion, notionPage };
