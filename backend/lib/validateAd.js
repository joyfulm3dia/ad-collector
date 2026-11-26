// 광고/일정 등록·수정 요청 검증
// 프론트엔드 CATEGORIES(frontend/src/App.tsx)·입력창 maxLength 와 반드시 같은 값을 유지할 것.
const CATEGORIES = ["부서별 행사일정", "외부사역", "교우소식", "광고", "영상광고"];

const LIMITS = { title: 200, author: 50, content: 5000, location: 200 };

const isText = (v) => typeof v === 'string';
const isBlank = (v) => !isText(v) || v.trim() === '';

function validateAdPayload(body) {
  const { title, content, author, category, location, eventDate } = body || {};
  const errors = [];

  if (isBlank(title)) errors.push('제목을 입력해주세요.');
  else if (title.length > LIMITS.title) errors.push(`제목은 ${LIMITS.title}자 이내로 입력해주세요.`);

  if (isBlank(content)) errors.push('내용을 입력해주세요.');
  else if (content.length > LIMITS.content) errors.push(`내용은 ${LIMITS.content}자 이내로 입력해주세요.`);

  if (isBlank(author)) errors.push('작성자를 입력해주세요.');
  else if (author.length > LIMITS.author) errors.push(`작성자는 ${LIMITS.author}자 이내로 입력해주세요.`);

  if (!CATEGORIES.includes(category)) errors.push('올바른 카테고리를 선택해주세요.');

  // 장소·행사 일자는 선택 항목: 값이 있을 때만 형식을 본다.
  if (location !== undefined && location !== null && location !== '') {
    if (!isText(location)) errors.push('장소 형식이 올바르지 않습니다.');
    else if (location.length > LIMITS.location) errors.push(`장소는 ${LIMITS.location}자 이내로 입력해주세요.`);
  }
  if (eventDate !== undefined && eventDate !== null && eventDate !== '') {
    if (!isText(eventDate) || Number.isNaN(new Date(eventDate).getTime())) {
      errors.push('행사 일자 형식이 올바르지 않습니다.');
    }
  }

  return { valid: errors.length === 0, errors };
}

module.exports = { validateAdPayload, CATEGORIES, LIMITS };
