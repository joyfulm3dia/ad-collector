import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import './App.css';
import { createAd, deleteAd, errorMessage, listAds, updateAd } from './api.ts';
import type { Ad } from './api.ts';
import AdCard from './AdCard.tsx';
import { CATEGORIES, EVENT_CATEGORY, LIMITS, TIME_OPTIONS } from './constants.ts';
import { categorizeAds, getWeekRange } from './schedule.ts';

type View = 'submit' | 'dashboard' | 'events';

const EMPTY_FORM = { title: '', content: '', author: '', category: '광고', location: '', eventDate: '' };

// 폼의 "날짜T시간" 값을 서버로 보낼 ISO 시각으로 바꾼다. 행사 일정이 아니면 지금 시각(= 이번 주 게시).
function toEventDateISO(category: string, eventDate: string): string {
  if (category === EVENT_CATEGORY && eventDate) {
    const [datePart, timePart] = eventDate.split('T');
    const date = datePart || new Date().toISOString().split('T')[0];
    return new Date(`${date}T${timePart || '09:00'}`).toISOString();
  }
  return new Date().toISOString();
}

// 수정 폼에 채울 "날짜T시간" 값 (시간은 30분 단위 선택지에 맞춰 내림)
function toFormEventDate(value: string): string {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${d.getMinutes() < 30 ? '00' : '30'}`;
}

function PageTitle({ children }: { children: ReactNode }) {
  return (
    <h1>
      <img className="page-logo" src="/logo.png" alt="Joyful" /> {children}
    </h1>
  );
}

function App() {
  const [view, setView] = useState<View>('dashboard');
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [editing, setEditing] = useState<Pick<Ad, 'id' | 'regDate'> | null>(null);
  const [status, setStatus] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ads, setAds] = useState<Ad[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // 목록 불러오기: reloadKey 가 바뀔 때마다 새로 받아온다. 화면을 떠났거나 새 요청이 시작되면 이전 응답은 버린다.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await listAds();
        if (cancelled) return;
        setAds(data);
        setLoadError('');
      } catch (e) {
        if (!cancelled) setLoadError(errorMessage(e, '목록을 불러오지 못했습니다.'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const reload = () => {
    setLoading(true);
    setReloadKey((k) => k + 1);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return; // 더블클릭으로 같은 글이 두 번 등록되는 것 방지
    setSubmitting(true);
    setStatus('제출 중...');
    try {
      const input = { ...formData, eventDate: toEventDateISO(formData.category, formData.eventDate) };
      if (editing) {
        await updateAd(editing, input);
        setStatus('✅ 성공적으로 수정되었습니다!');
        setEditing(null);
      } else {
        await createAd(input);
        setStatus('✅ 성공적으로 제출되었습니다!');
      }
      setFormData(EMPTY_FORM);
      reload();
      setTimeout(() => setStatus(''), 3000);
    } catch (error) {
      setStatus(`❌ ${errorMessage(error, '작업에 실패했습니다.')}`);
      console.error(error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (ad: Ad) => {
    if (!confirm('정말 삭제하시겠습니까?')) return;
    try {
      await deleteAd(ad);
    } catch (error) {
      alert(errorMessage(error, '삭제에 실패했습니다.'));
    }
    reload(); // 성공이든 "이미 지워진 글" 이든 최신 목록으로 맞춘다
  };

  const handleEdit = (ad: Ad) => {
    setEditing({ id: ad.id, regDate: ad.regDate });
    setFormData({
      title: ad.title,
      content: ad.content,
      author: ad.author,
      category: ad.category,
      location: ad.location || '',
      eventDate: toFormEventDate(ad.date),
    });
    setStatus('');
    setView('submit');
  };

  const handleNav = (next: View) => {
    if (next !== 'submit') {
      setEditing(null);
      setFormData(EMPTY_FORM);
      reload();
    }
    setStatus('');
    setView(next);
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const week = getWeekRange();
  const { currentWeek, futureEvents } = categorizeAds(ads, week);

  const renderCards = (list: Ad[] | undefined, emptyText: string, showEventMeta = false) =>
    list && list.length > 0 ? (
      list.map((ad) => (
        <AdCard key={ad.id} ad={ad} showEventMeta={showEventMeta} onEdit={handleEdit} onDelete={handleDelete} />
      ))
    ) : (
      <p className="no-data">{emptyText}</p>
    );

  // 불러오는 중 / 불러오기 실패 / 정상 — "비어 있음"과 "실패"가 헷갈리지 않게 구분해서 보여 준다.
  const withLoadState = (render: () => ReactNode) => {
    if (loading) {
      return (
        <p className="loading-msg">
          불러오는 중...
          <small>서버가 한동안 잠들어 있었다면 처음 한 번은 최대 1분쯤 걸릴 수 있어요.</small>
        </p>
      );
    }
    if (loadError) {
      return (
        <div className="error-box">
          <p>⚠️ {loadError}</p>
          <button type="button" onClick={reload}>다시 시도</button>
        </div>
      );
    }
    return render();
  };

  const [eventDay = '', eventTime = '09:00'] = formData.eventDate.split('T');

  return (
    <div className="container">
      <nav className="nav">
        <button className={view === 'dashboard' ? 'active' : ''} onClick={() => handleNav('dashboard')}>대시보드</button>
        <button className={view === 'events' ? 'active' : ''} onClick={() => handleNav('events')}>부서별 행사</button>
        <button className={view === 'submit' ? 'active' : ''} onClick={() => handleNav('submit')}>광고/일정 제출</button>
      </nav>

      {view === 'submit' && (
        <div className="view-content">
          <PageTitle>광고/일정</PageTitle>
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label>제목</label>
              <input name="title" value={formData.title} onChange={handleChange} required maxLength={LIMITS.title} placeholder="광고 제목을 입력하세요" />
            </div>
            <div className="form-group">
              <label>작성자</label>
              <input name="author" value={formData.author} onChange={handleChange} required maxLength={LIMITS.author} placeholder="이름 또는 닉네임" />
            </div>
            <div className="form-group">
              <label>카테고리</label>
              <select name="category" value={formData.category} onChange={handleChange}>
                {CATEGORIES.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
              </select>
            </div>
            {formData.category === EVENT_CATEGORY && (
              <>
                <div className="form-group">
                  <label>행사 일시</label>
                  <div className="datetime-row">
                    <input
                      type="date"
                      name="eventDateOnly"
                      value={eventDay}
                      onChange={(e) => setFormData({ ...formData, eventDate: `${e.target.value}T${eventTime}` })}
                      required
                      style={{ flex: 2 }}
                    />
                    <select
                      name="eventTimeOnly"
                      value={eventTime}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          eventDate: `${eventDay || new Date().toISOString().split('T')[0]}T${e.target.value}`,
                        })
                      }
                      style={{ flex: 1 }}
                    >
                      {TIME_OPTIONS.map((time) => <option key={time} value={time}>{time}</option>)}
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label>장소</label>
                  <input name="location" value={formData.location} onChange={handleChange} required maxLength={LIMITS.location} placeholder="행사 장소를 입력하세요" />
                </div>
              </>
            )}
            <div className="form-group">
              <label>내용</label>
              <textarea name="content" value={formData.content} onChange={handleChange} required maxLength={LIMITS.content} placeholder="광고 내용을 상세히 적어주세요" rows={5}></textarea>
            </div>
            <button type="submit" disabled={submitting}>{submitting ? '제출 중...' : '광고/일정 제출'}</button>
          </form>
          {status && <p className="status-msg">{status}</p>}
        </div>
      )}

      {view === 'events' && (
        <div className="view-content">
          <PageTitle>부서별 행사 일정</PageTitle>
          <div className="week-section">
            <h2 className="week-title">{week.text}</h2>
            {withLoadState(() => (
              <>
                <div className="category-section">
                  <h3 className="category-title">이번 주 행사</h3>
                  <div className="ad-list">
                    {renderCards(currentWeek[EVENT_CATEGORY], '이번 주 예정된 행사가 없습니다.', true)}
                  </div>
                </div>
                {futureEvents.length > 0 && (
                  <div className="category-section">
                    <h3 className="category-title">다음 주 이후 행사 일정</h3>
                    <div className="ad-list">{renderCards(futureEvents, '', true)}</div>
                  </div>
                )}
              </>
            ))}
          </div>
        </div>
      )}

      {view === 'dashboard' && (
        <div className="view-content">
          <PageTitle>Ministry Schedule</PageTitle>
          <div className="week-section">
            <h2 className="week-title">{week.text}</h2>
            {withLoadState(() =>
              CATEGORIES.filter((cat) => cat !== EVENT_CATEGORY).map((category) => (
                <div key={category} className="category-section">
                  <h3 className="category-title">{category}</h3>
                  <div className="ad-list">{renderCards(currentWeek[category], '해당 주간에 등록된 내용이 없습니다.')}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
