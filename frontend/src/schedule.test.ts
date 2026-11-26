import test from 'node:test';
import assert from 'node:assert/strict';
import { getWeekRange, parseAdDate, categorizeAds } from './schedule.ts';
import type { Ad } from './api.ts';

// 2026-10-19 는 월요일, 2026-10-25 는 주일(일요일). 시간대 영향을 피하려고 로컬 시간으로 만든다.
const local = (m: number, d: number, h = 12) => new Date(2026, m - 1, d, h, 0, 0);

const ad = (id: number, category: string, date: string | undefined): Ad => ({
  id,
  date: date as string,
  regDate: '',
  title: `t${id}`,
  content: 'c',
  author: 'a',
  category,
});

test('getWeekRange: 주중 날짜는 그 주 월요일 00:00 ~ 주일 23:59:59 를 돌려준다', () => {
  const { monday, sunday } = getWeekRange(local(10, 21, 15));
  assert.equal(monday.getTime(), new Date(2026, 9, 19, 0, 0, 0, 0).getTime());
  assert.equal(sunday.getTime(), new Date(2026, 9, 25, 23, 59, 59, 999).getTime());
});

test('getWeekRange: 주일(일요일)은 그 날로 끝나는 주에 속한다', () => {
  const { monday, sunday } = getWeekRange(local(10, 25, 23));
  assert.equal(monday.getDate(), 19);
  assert.equal(sunday.getDate(), 25);
});

test('getWeekRange: 월요일 0시는 그 날이 시작하는 주', () => {
  const { monday } = getWeekRange(new Date(2026, 9, 19, 0, 0, 0));
  assert.equal(monday.getDate(), 19);
});

test('getWeekRange: 기준 날짜 객체를 바꾸지 않는다', () => {
  const base = local(10, 21);
  const before = base.getTime();
  getWeekRange(base);
  assert.equal(base.getTime(), before);
});

test('getWeekRange: 화면에 보이는 제목 문구', () => {
  assert.equal(getWeekRange(local(10, 21)).text, '2026년 10월 19일(월) ~ 10월 25일(주일) 주간 일정');
});

test('getWeekRange: 월·연도 경계를 넘는 주', () => {
  const { monday, sunday } = getWeekRange(local(12, 31)); // 2026-12-31 은 목요일
  assert.equal(`${monday.getMonth() + 1}/${monday.getDate()}`, '12/28');
  assert.equal(`${sunday.getFullYear()}-${sunday.getMonth() + 1}-${sunday.getDate()}`, '2027-1-3');
});

test('parseAdDate: ISO·점으로 구분된 날짜를 읽고, 못 읽으면 null', () => {
  assert.ok(parseAdDate(local(10, 21).toISOString()));
  assert.equal(parseAdDate('2026. 10. 21')?.getDate(), 21);
  assert.equal(parseAdDate('날짜아님'), null);
  assert.equal(parseAdDate(undefined), null);
  assert.equal(parseAdDate(''), null);
});

test('categorizeAds: 이번 주는 카테고리별로, 다음 주 이후는 행사일정만, 지난 건 제외', () => {
  const week = getWeekRange(local(10, 21));
  const ads = [
    ad(1, '광고', local(10, 21).toISOString()),
    ad(2, '부서별 행사일정', local(10, 22).toISOString()),
    ad(3, '부서별 행사일정', local(10, 28).toISOString()), // 다음 주 → futureEvents
    ad(4, '광고', local(10, 28).toISOString()), // 다음 주 일반 광고 → 제외
    ad(5, '부서별 행사일정', local(10, 10).toISOString()), // 지난 행사 → 제외
    ad(6, '광고', '날짜아님'), // 해석 불가 → 제외
    ad(7, '광고', undefined), // 날짜 없음 → 제외
    ad(8, '부서별 행사일정', local(11, 4).toISOString()), // 더 먼 미래
  ];
  const { currentWeek, futureEvents } = categorizeAds(ads, week);
  assert.deepEqual(currentWeek['광고']?.map((a) => a.id), [1]);
  assert.deepEqual(currentWeek['부서별 행사일정']?.map((a) => a.id), [2]);
  assert.deepEqual(futureEvents.map((a) => a.id), [3, 8]); // 날짜 오름차순
});

test('categorizeAds: 카테고리가 비어 있으면 "기타" 로 모은다', () => {
  const week = getWeekRange(local(10, 21));
  const { currentWeek } = categorizeAds([ad(1, '', local(10, 21).toISOString())], week);
  assert.equal(currentWeek['기타']?.length, 1);
});
