import { useState } from 'react'
import { ExternalLink, Film } from 'lucide-react'

const PLATFORM = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram' }
const count = value => (value == null ? '미확인' : Number(value).toLocaleString('ko-KR'))
const day = value => { const time = value ? new Date(value) : null; return time && !Number.isNaN(time.getTime()) ? time.toLocaleDateString('ko-KR') : '미확인' }

// Finds high-performing short videos on the platforms. Results are candidates; one is kept only when saved.
export function ReferenceSearch({ brandId, request }) {
  const [form, setForm] = useState({ platform: 'youtube', q: '', period: '', region: '', minViews: '' }), [state, setState] = useState({ busy: false, data: null, error: '', asked: null })
  const [saving, setSaving] = useState(null), [saved, setSaved] = useState({}), [saveError, setSaveError] = useState('')
  const set = key => event => setForm({ ...form, [key]: event.target.value })
  const search = async event => { event.preventDefault(); if (state.busy || !form.q.trim()) return
    setState({ busy: true, data: null, error: '', asked: form.platform }); setSaved({}); setSaveError('')
    try { const data = await request('library/search?' + new URLSearchParams({ brandId: String(brandId), platform: form.platform, q: form.q.trim(), period: form.period, region: form.region, minViews: form.minViews })); setState({ busy: false, data, error: '', asked: form.platform }) }
    catch (e) { setState({ busy: false, data: null, error: e.message, asked: form.platform }) } }
  const save = async video => { if (saving !== null) return; setSaving(video.url); setSaveError('')
    try { await request('references', { brandId, platform: state.asked, contentType: 'shortform', url: video.url, title: video.title, creator: video.creator, ...(video.views == null ? {} : { viewCount: video.views }) }); setSaved(current => ({ ...current, [video.url]: '내 레퍼런스에 저장됨' })) }
    catch (e) { if (/이미 저장된/.test(e.message)) setSaved(current => ({ ...current, [video.url]: '이미 내 레퍼런스에 있음' })); else setSaveError(e.message) } finally { setSaving(null) } }
  const data = state.data
  return <section className="ol" aria-label="레퍼런스 새로 찾기">
    <form className="op-editor or-search" role="search" onSubmit={search}>
      <label>플랫폼<select value={form.platform} onChange={set('platform')}>{Object.entries(PLATFORM).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label>검색어<input value={form.q} maxLength={100} required placeholder="예: 수분 세럼 루틴" onChange={set('q')}/></label>
      <label>기간<select value={form.period} onChange={set('period')}><option value="">기본 설정</option><option value="1d">최근 1일</option><option value="3d">최근 3일</option><option value="7d">최근 7일</option><option value="30d">최근 30일</option></select></label>
      <label>국가<select value={form.region} onChange={set('region')}><option value="">기본 설정</option>{[['KR', '대한민국'], ['US', '미국'], ['JP', '일본'], ['GB', '영국'], ['TW', '대만'], ['TH', '태국'], ['VN', '베트남'], ['ID', '인도네시아']].map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label>최소 조회수<select value={form.minViews} onChange={set('minViews')}><option value="">기본 설정</option><option value="0">제한 없음</option><option value="10000">1만 이상</option><option value="100000">10만 이상</option><option value="500000">50만 이상</option><option value="1000000">100만 이상</option></select></label>
      <div className="iw-actions"><button type="submit" className="iw-button iw-primary" disabled={state.busy || !form.q.trim()}>{state.busy ? '찾는 중…' : '찾기'}</button></div>
    </form>
    {state.error && <p role="alert" className="iw-alert">{state.error}</p>}{saveError && <p role="alert" className="iw-alert">{saveError}</p>}
    {data?.unavailable && <p role="alert" className="iw-alert">{PLATFORM[state.asked]} 검색을 실행하지 못했습니다: {data.unavailable} 원본 주소를 알고 있다면 "내 레퍼런스"에서 주소로 저장할 수 있습니다.</p>}
    {data && !data.unavailable && <p className="iw-context" role="status">{data.videos.length ? `${data.videos.length}건을 찾았습니다.` : '조건에 맞는 영상이 없습니다. 기간을 넓히거나 최소 조회수를 낮춰 보세요.'} 적용 조건: 최근 {data.filters.period.replace('d', '일')} · {data.filters.region} · 조회수 {Number(data.filters.minViews).toLocaleString('ko-KR')} 이상</p>}
    {data && data.videos.length > 0 && <ul className="ol-grid">{data.videos.map((video, index) => <li key={video.url || index} className="ol-card">
      <div className="ol-thumb">{video.thumbnail ? <img src={video.thumbnail} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"/> : <span className="ol-thumb-empty"><Film size={22} aria-hidden="true"/>미리보기 미확인</span>}<span className="ol-views"><small>영상 조회수</small>{count(video.views)}</span></div>
      <div className="ol-body"><p className="ol-meta"><strong className={`ol-platform ol-${state.asked}`}>{PLATFORM[state.asked]}</strong></p><h4>{video.title || '제목 없음'}</h4><p className="ol-sub">{video.creator || '계정 미확인'}</p>
        <dl className="ol-dates"><div><dt>업로드 날짜</dt><dd>{day(video.publishedAt)}</dd></div><div><dt>좋아요 · 댓글</dt><dd>{count(video.likes)} · {count(video.comments)}</dd></div></dl>
        <div className="ol-actions">{!video.url ? <span className="iw-context">원본 주소 미확인 — 저장할 수 없습니다</span> : saved[video.url] ? <span role="status" className="ol-saved">{saved[video.url]}</span> : <button type="button" className="iw-button iw-primary" disabled={saving !== null} onClick={() => save(video)}>{saving === video.url ? '저장 중…' : '내 레퍼런스로 저장'}</button>}
          {video.url && <a className="iw-button" href={video.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} aria-hidden="true"/> 원본 보기</a>}</div></div></li>)}</ul>}
    <p className="iw-context">검색 결과는 참고 후보입니다. 찾았다고 해서 영상을 내려받거나 그대로 쓸 권리가 생기지는 않습니다. "기본 설정"은 ContentFlow 관리자가 정한 검색 기본값을 씁니다.</p>
  </section>
}
