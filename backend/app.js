const express = require('express');
const cors = require('cors');
const { validateAdPayload } = require('./lib/validateAd');
const { locateRow } = require('./lib/locateRow');
const { createRateLimiter } = require('./lib/rateLimit');
const { syncCreate, syncUpdate, syncDelete } = require('./lib/notionSync');

// 운영 프론트 도메인 + 로컬 개발 서버(Vite 기본 포트).
// 그 밖의 도메인(예: 새 Vercel 프리뷰 URL)은 .env 의 CORS_EXTRA_ORIGINS 에 쉼표로 구분해 추가.
const DEFAULT_ORIGINS = [
  'https://ad-collector.vercel.app',
  'https://ad-collector-gkbyl03w-joyfulchurchministry-collabs-projects.vercel.app',
  'https://joyfulschedule.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

const trimmed = (v) => (typeof v === 'string' ? v.trim() : v);

// 외부 서비스(시트·Notion)는 전부 밖에서 주입받는다 — 그래서 가짜로 갈아 끼워 테스트할 수 있다.
function createApp({
  getSheet,
  resetSheet = () => {},
  notion,
  notionDbId,
  extraOrigins = [],
  log = console,
  writeLimit = { windowMs: 60 * 1000, max: 30 },
}) {
  const app = express();
  app.set('trust proxy', 1); // Render 프록시 뒤에서 실제 접속자 IP 를 보기 위함
  app.use(cors({ origin: [...DEFAULT_ORIGINS, ...extraOrigins] }));
  app.use(express.json());

  const writeLimiter = createRateLimiter(writeLimit);

  // 외부 호출 없는 가벼운 상태 확인 — 모니터링·슬립 방지용 핑 대상.
  app.get('/health', (req, res) => res.json({ ok: true, uptime: Math.round(process.uptime()) }));

  // 시트 작업이 실패하면 캐시된 연결을 버리고 500 으로 응답한다. 내부 오류 문구는 클라이언트에 주지 않는다.
  const fail = (res, label, error, message) => {
    log.error(`${label}:`, error);
    resetSheet();
    return res.status(500).json({ success: false, message });
  };

  // 1. 조회
  app.get('/api/ads', async (req, res) => {
    try {
      const sheet = await getSheet();
      const rows = await sheet.getRows();

      const ads = rows
        .map((row) => {
          const data = row.toObject();
          return {
            id: row.rowNumber, // 시트 상의 행 번호(수정·삭제 때 기록 일시와 함께 확인용으로 되돌려 보냄)
            date: data['행사 일자'] || data['날짜'],
            regDate: data['날짜'],
            title: data['제목'],
            content: data['내용'],
            author: data['작성자'],
            category: data['카테고리'],
            location: data['장소'],
          };
        })
        .filter((ad) => ad.title || ad.content);

      res.status(200).json({ success: true, data: ads });
    } catch (error) {
      fail(res, 'Error fetching ads', error, '데이터를 가져오는데 실패했습니다.');
    }
  });

  // 2. 등록 — 원본(시트)에 먼저 쓰고, Notion 백업은 실패해도 등록 자체는 성공으로 본다.
  app.post('/api/ads', writeLimiter, async (req, res) => {
    const { valid, errors } = validateAdPayload(req.body);
    if (!valid) return res.status(400).json({ success: false, message: errors.join(' ') });

    const title = trimmed(req.body.title);
    const content = trimmed(req.body.content);
    const author = trimmed(req.body.author);
    const location = trimmed(req.body.location) || '';
    const { category } = req.body;
    const now = new Date().toISOString();
    const eventDate = req.body.eventDate || now;

    try {
      const sheet = await getSheet();
      await sheet.addRow({
        날짜: now,
        제목: title,
        내용: content,
        작성자: author,
        카테고리: category,
        장소: location,
        '행사 일자': eventDate,
      });
    } catch (error) {
      return fail(res, 'Error saving ad', error, '저장 중 오류가 발생했습니다.');
    }

    const backup = await syncCreate(notion, notionDbId, { title, content, author, category, location, eventDate }, now, log);
    res.status(200).json({
      success: true,
      message: '광고가 성공적으로 등록되었습니다!',
      notionSynced: backup.synced,
    });
  });

  // 3. 삭제 — 화면이 보던 글(id + regDate)이 맞을 때만 지운다.
  app.delete('/api/ads/:id', writeLimiter, async (req, res) => {
    try {
      const sheet = await getSheet();
      const rows = await sheet.getRows();
      const target = locateRow(rows, parseInt(req.params.id, 10), req.query.regDate);
      if (!target) {
        return res.status(404).json({ success: false, message: '이미 삭제되었거나 바뀐 글입니다. 새로고침해 주세요.' });
      }

      const before = { title: target.get('제목'), regDate: target.get('날짜') };
      await target.delete();
      const backup = await syncDelete(notion, notionDbId, before, log);
      res.status(200).json({ success: true, notionSynced: backup.synced });
    } catch (error) {
      fail(res, 'Error deleting ad', error, '삭제 중 오류가 발생했습니다.');
    }
  });

  // 4. 수정
  app.put('/api/ads/:id', writeLimiter, async (req, res) => {
    const { valid, errors } = validateAdPayload(req.body);
    if (!valid) return res.status(400).json({ success: false, message: errors.join(' ') });

    const title = trimmed(req.body.title);
    const content = trimmed(req.body.content);
    const author = trimmed(req.body.author);
    const location = trimmed(req.body.location) || '';
    const { category, regDate } = req.body;

    try {
      const sheet = await getSheet();
      const rows = await sheet.getRows();
      const target = locateRow(rows, parseInt(req.params.id, 10), regDate);
      if (!target) {
        return res.status(404).json({ success: false, message: '이미 삭제되었거나 바뀐 글입니다. 새로고침해 주세요.' });
      }

      // Notion 에서 같은 글을 찾는 열쇠 — 반드시 수정 "전" 값으로 잡아 둔다.
      const before = { title: target.get('제목'), regDate: target.get('날짜') };
      const eventDate = req.body.eventDate || target.get('행사 일자') || '';

      target.assign({
        제목: title,
        내용: content,
        작성자: author,
        카테고리: category,
        장소: location,
        '행사 일자': eventDate,
      });
      await target.save();

      const backup = await syncUpdate(notion, notionDbId, before, { title, content, author, category, location, eventDate }, log);
      res.status(200).json({ success: true, notionSynced: backup.synced });
    } catch (error) {
      fail(res, 'Error updating ad', error, '수정 중 오류가 발생했습니다.');
    }
  });

  // 깨진 JSON·너무 큰 본문 등도 HTML 오류 페이지 대신 JSON 으로 응답한다.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ success: false, message: '잘못된 요청 형식입니다.' });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ success: false, message: '요청 내용이 너무 큽니다.' });
    }
    log.error('Unhandled error:', err);
    res.status(500).json({ success: false, message: '서버 오류가 발생했습니다.' });
  });

  return app;
}

module.exports = { createApp, DEFAULT_ORIGINS };
