import type { Ad } from './api.ts';
import { formatEventTime, formatRegTime } from './schedule.ts';

interface Props {
  ad: Ad;
  showEventMeta?: boolean; // 행사 일시·장소 표시 (부서별 행사 화면)
  onEdit: (ad: Ad) => void;
  onDelete: (ad: Ad) => void;
}

export default function AdCard({ ad, showEventMeta = false, onEdit, onDelete }: Props) {
  return (
    <div className="ad-card">
      <h3>{ad.title || '제목 없음'}</h3>
      {showEventMeta && (
        <div className="ad-meta">
          <div className="ad-date-badge">📅 {formatEventTime(ad.date)}</div>
          {ad.location && <div className="ad-location">📍 {ad.location}</div>}
        </div>
      )}
      <p>{ad.content || '내용이 없습니다.'}</p>
      <div className="ad-footer">
        <span className="reg-date">
          {ad.author || '익명'} | 기록: {formatRegTime(ad.regDate)}
        </span>
        <div className="ad-actions">
          <button onClick={() => onEdit(ad)}>수정</button>
          <button onClick={() => onDelete(ad)}>삭제</button>
        </div>
      </div>
    </div>
  );
}
