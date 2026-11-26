import axios from 'axios';

// 로컬 개발 중엔 frontend/.env 에 VITE_API_URL 을 설정하면 로컬 백엔드를 바라본다.
// 설정하지 않으면 운영 서버를 그대로 사용한다.
const API_URL = import.meta.env.VITE_API_URL || 'https://ad-collector-backend.onrender.com';

export interface Ad {
  id: number; // 시트 상의 행 번호 — 수정·삭제 때 regDate 와 함께 보내 "그 글이 맞는지" 서버가 확인한다
  date: string; // 행사 일자 (주간 분류 기준)
  regDate: string; // 실제 기록 일시
  title: string;
  content: string;
  author: string;
  category: string;
  location?: string;
}

export interface AdInput {
  title: string;
  content: string;
  author: string;
  category: string;
  location: string;
  eventDate: string;
}

// Render 무료 플랜은 한동안 안 쓰면 서버가 잠들어 첫 요청이 1분 가까이 걸릴 수 있다 → 넉넉한 제한 시간.
const http = axios.create({ baseURL: API_URL, timeout: 70_000 });

export async function listAds(): Promise<Ad[]> {
  const { data } = await http.get('/api/ads');
  if (!data.success) throw new Error(data.message || '목록을 불러오지 못했습니다.');
  return data.data;
}

export const createAd = (input: AdInput) => http.post('/api/ads', input);

export const updateAd = (target: Pick<Ad, 'id' | 'regDate'>, input: AdInput) =>
  http.put(`/api/ads/${target.id}`, { ...input, regDate: target.regDate });

export const deleteAd = (target: Pick<Ad, 'id' | 'regDate'>) =>
  http.delete(`/api/ads/${target.id}`, { params: { regDate: target.regDate } });

// 서버가 보낸 안내 문구(예: "제목을 입력해주세요.")가 있으면 그대로, 없으면 상황별 기본 문구.
export function errorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.message;
    if (typeof message === 'string' && message) return message;
    if (error.code === 'ECONNABORTED') return '서버 응답이 너무 늦습니다. 잠시 후 다시 시도해 주세요.';
    if (!error.response) return '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.';
  }
  return fallback;
}
