// 아주 단순한 메모리 기반 요청 제한 (IP 당 시간 창 안에 max 회).
// 인증이 없는 지금, 스팸·무단 대량 호출을 완화하는 최소한의 장치다.
// 서버가 한 대(Render 단일 인스턴스)라는 전제 — 여러 대로 늘리면 공유 저장소가 필요하다.
function createRateLimiter({ windowMs, max, now = Date.now }) {
  const hits = new Map(); // ip -> { count, resetAt }

  return function rateLimit(req, res, next) {
    const t = now();

    // 메모리가 무한정 커지지 않게, 항목이 많아지면 만료된 것부터 치운다.
    if (hits.size > 1000) {
      for (const [key, v] of hits) if (v.resetAt <= t) hits.delete(key);
    }

    const key = req.ip || 'unknown';
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= t) {
      entry = { count: 0, resetAt: t + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - t) / 1000)));
      return res.status(429).json({
        success: false,
        message: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.',
      });
    }
    next();
  };
}

module.exports = { createRateLimiter };
