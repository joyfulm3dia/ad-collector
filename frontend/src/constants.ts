// 백엔드(backend/lib/validateAd.js)의 CATEGORIES·LIMITS 와 반드시 같은 값을 유지할 것.
export const CATEGORIES = ['부서별 행사일정', '외부사역', '교우소식', '광고', '영상광고'];

export const EVENT_CATEGORY = '부서별 행사일정';

export const LIMITS = { title: 200, author: 50, content: 5000, location: 200 };

// 행사 시각 선택지: 00:00, 00:30, ... 23:30
export const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => {
  const hour = Math.floor(i / 2).toString().padStart(2, '0');
  const minute = i % 2 === 0 ? '00' : '30';
  return `${hour}:${minute}`;
});
