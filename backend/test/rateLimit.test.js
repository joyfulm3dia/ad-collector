const test = require('node:test');
const assert = require('node:assert/strict');
const { createRateLimiter } = require('../lib/rateLimit');
const { missingEnv } = require('../lib/env');

function run(limiter, ip) {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    set(k, v) { this.headers[k] = v; return this; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
  let passed = false;
  limiter({ ip }, res, () => { passed = true; });
  return { passed, res };
}

test('한도 이내 요청은 통과시킨다', () => {
  const limiter = createRateLimiter({ windowMs: 1000, max: 3 });
  for (let i = 0; i < 3; i++) assert.equal(run(limiter, '1.1.1.1').passed, true);
});

test('한도를 넘으면 429 와 안내 메시지를 돌려주고 다음으로 넘기지 않는다', () => {
  const limiter = createRateLimiter({ windowMs: 1000, max: 2 });
  run(limiter, '1.1.1.1');
  run(limiter, '1.1.1.1');
  const { passed, res } = run(limiter, '1.1.1.1');
  assert.equal(passed, false);
  assert.equal(res.statusCode, 429);
  assert.equal(res.body.success, false);
  assert.ok(res.headers['Retry-After']);
});

test('IP 별로 따로 센다', () => {
  const limiter = createRateLimiter({ windowMs: 1000, max: 1 });
  assert.equal(run(limiter, '1.1.1.1').passed, true);
  assert.equal(run(limiter, '2.2.2.2').passed, true);
  assert.equal(run(limiter, '1.1.1.1').passed, false);
});

test('시간 창이 지나면 다시 허용한다', () => {
  let t = 0;
  const limiter = createRateLimiter({ windowMs: 1000, max: 1, now: () => t });
  assert.equal(run(limiter, '1.1.1.1').passed, true);
  assert.equal(run(limiter, '1.1.1.1').passed, false);
  t = 1001;
  assert.equal(run(limiter, '1.1.1.1').passed, true);
});

test('missingEnv: 비었거나 공백뿐인 값도 누락으로 본다', () => {
  const env = {
    GOOGLE_SHEET_ID: 'x',
    GOOGLE_SERVICE_ACCOUNT_EMAIL: '  ',
    GOOGLE_PRIVATE_KEY: 'k',
  };
  const missing = missingEnv(env);
  assert.ok(missing.includes('GOOGLE_SERVICE_ACCOUNT_EMAIL'));
  assert.ok(missing.includes('NOTION_TOKEN'));
  assert.ok(missing.includes('NOTION_DB_ID'));
  assert.equal(missing.includes('GOOGLE_SHEET_ID'), false);
});
