import type { Ad } from './api.ts';
import { EVENT_CATEGORY } from './constants.ts';

export interface WeekRange {
  text: string;
  monday: Date;
  sunday: Date;
}

// base 가 속한 주(월요일 00:00 ~ 주일 23:59:59.999). base 는 바꾸지 않는다.
export function getWeekRange(base: Date = new Date()): WeekRange {
  const monday = new Date(base);
  monday.setDate(base.getDate() - ((base.getDay() + 6) % 7)); // 일요일(0)은 6일 전 월요일
  monday.setHours(0, 0, 0, 0);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);

  const text =
    `${monday.getFullYear()}년 ${monday.getMonth() + 1}월 ${monday.getDate()}일(월) ~ ` +
    `${sunday.getMonth() + 1}월 ${sunday.getDate()}일(주일) 주간 일정`;
  return { text, monday, sunday };
}

// 시트에는 ISO 문자열 외에 "2026. 10. 21" 같은 손으로 쓴 날짜도 있을 수 있다.
export function parseAdDate(value: string | undefined): Date | null {
  if (!value) return null;
  let d = new Date(value);
  if (Number.isNaN(d.getTime())) d = new Date(value.replace(/\./g, '-').replace(/\s/g, ''));
  return Number.isNaN(d.getTime()) ? null : d;
}

export interface CategorizedAds {
  currentWeek: Record<string, Ad[]>; // 이번 주: 카테고리별
  futureEvents: Ad[]; // 다음 주 이후: 부서별 행사일정만, 날짜 오름차순
}

export function categorizeAds(ads: Ad[], week: WeekRange): CategorizedAds {
  const result: CategorizedAds = { currentWeek: {}, futureEvents: [] };

  for (const ad of ads) {
    const date = parseAdDate(ad.date);
    if (!date) continue;

    const category = ad.category || '기타';
    if (date >= week.monday && date <= week.sunday) {
      (result.currentWeek[category] ??= []).push(ad);
    } else if (date > week.sunday && category === EVENT_CATEGORY) {
      result.futureEvents.push(ad);
    }
  }

  result.futureEvents.sort(
    (a, b) => (parseAdDate(a.date)?.getTime() ?? 0) - (parseAdDate(b.date)?.getTime() ?? 0)
  );
  return result;
}

export function formatEventTime(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const day = d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
  const time = d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${day} ${time}`;
}

export function formatRegTime(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const day = d.toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' });
  const time = d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${day} ${time}`;
}
