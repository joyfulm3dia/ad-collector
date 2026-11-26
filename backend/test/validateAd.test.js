const test = require('node:test');
const assert = require('node:assert/strict');
const { validateAdPayload, CATEGORIES, LIMITS } = require('../lib/validateAd');

const valid = () => ({
  title: '제목',
  content: '내용',
  author: '홍길동',
  category: CATEGORIES[0],
});

test('필수 항목이 모두 채워지면 통과한다', () => {
  const result = validateAdPayload(valid());
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test('빈 본문은 모든 필수 필드에 대한 오류를 반환한다', () => {
  const result = validateAdPayload({});
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 4);
});

test('본문이 undefined/null 이어도 터지지 않는다', () => {
  assert.equal(validateAdPayload(undefined).valid, false);
  assert.equal(validateAdPayload(null).valid, false);
});

test('공백만 있는 값은 미입력으로 취급한다', () => {
  const result = validateAdPayload({ ...valid(), title: '   ' });
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes('제목을 입력해주세요.'));
});

test('목록에 없는 카테고리는 거부한다', () => {
  const result = validateAdPayload({ ...valid(), category: '존재하지않는카테고리' });
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes('올바른 카테고리를 선택해주세요.'));
});

test('문자열이 아닌 값(객체·숫자)은 거부한다', () => {
  assert.equal(validateAdPayload({ ...valid(), title: { a: 1 } }).valid, false);
  assert.equal(validateAdPayload({ ...valid(), content: 123 }).valid, false);
});

test('길이 제한을 넘으면 거부한다', () => {
  const tooLong = (n) => 'a'.repeat(n + 1);
  assert.equal(validateAdPayload({ ...valid(), title: tooLong(LIMITS.title) }).valid, false);
  assert.equal(validateAdPayload({ ...valid(), author: tooLong(LIMITS.author) }).valid, false);
  assert.equal(validateAdPayload({ ...valid(), content: tooLong(LIMITS.content) }).valid, false);
  assert.equal(validateAdPayload({ ...valid(), location: tooLong(LIMITS.location) }).valid, false);
});

test('길이 제한 경계값은 통과한다', () => {
  const result = validateAdPayload({
    ...valid(),
    title: 'a'.repeat(LIMITS.title),
    content: 'a'.repeat(LIMITS.content),
  });
  assert.equal(result.valid, true);
});

test('장소는 선택이지만 문자열이어야 한다', () => {
  assert.equal(validateAdPayload({ ...valid(), location: '본당' }).valid, true);
  assert.equal(validateAdPayload({ ...valid(), location: 5 }).valid, false);
});

test('행사 일자는 비어 있거나 해석 가능한 날짜여야 한다', () => {
  assert.equal(validateAdPayload({ ...valid(), eventDate: '' }).valid, true);
  assert.equal(validateAdPayload({ ...valid(), eventDate: '2026-10-25T09:00:00.000Z' }).valid, true);
  const bad = validateAdPayload({ ...valid(), eventDate: '날짜아님' });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.includes('행사 일자 형식이 올바르지 않습니다.'));
});
