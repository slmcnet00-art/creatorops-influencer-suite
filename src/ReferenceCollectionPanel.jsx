import { shortformReferenceThumbnail } from '../shared/shortformPlanning.js'
import { useCallback, useEffect, useState } from 'react'
import { getAuthenticatedApiHeaders } from './backendSync.js'
import { REFERENCE_FORMATS } from '../shared/referenceCollection.js'
import './referenceCollection.css'
const base = import.meta.env.VITE_CREATOROPS_API_BASE_URL || ''
async function collectionApi(path, body) {
  const response = await fetch(`${base}/references/collections${path}`, { method: body ? 'POST' : 'GET', headers: await getAuthenticatedApiHeaders(), ...(body ? { body: JSON.stringify(body) } : {}) })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.message || '수집 요청을 처리하지 못했습니다.')
  return payload.data
}
const states = { queued: '대기', running: '수집 중', paused: '중단됨', blocked: '인증·한도·연결 확인 필요', needs_more_sources: '확인 가능한 결과 소진 · 목표 미달', completed: '목표 달성' }
export default function ReferenceCollectionPanel({ campaigns = [], onAttach, onChooseReference, initialOpen = false }) {
  const [open, setOpen] = useState(initialOpen), [tab, setTab] = useState('library')
  const [form, setForm] = useState({ topics: '레시피, 요리, 식비 절감, 푸드, 다이어트 요리', countries: ['KR', 'JP', 'US'], platforms: ['TikTok', 'Instagram'], target: 200, minViews: 500000 })
  const [jobs, setJobs] = useState([]), [library, setLibrary] = useState({ items: [], page: 1, total: 0 })
  const [filter, setFilter] = useState({ q: '', country: '', platform: '', format: '', page: 1 }), [search, setSearch] = useState('')
  const [selection, setSelection] = useState([]), [campaignId, setCampaignId] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const load = useCallback(async () => {
    const [nextJobs, nextLibrary] = await Promise.all([collectionApi(''), collectionApi(`/library?${new URLSearchParams(filter)}`)])
    setJobs(nextJobs.jobs); setLibrary(nextLibrary)
  }, [filter])
  useEffect(() => {
    if (!open) return
    let alive = true
    Promise.all([collectionApi(''), collectionApi(`/library?${new URLSearchParams(filter)}`)]).then(([nextJobs, nextLibrary]) => {
      if (alive) { setJobs(nextJobs.jobs); setLibrary(nextLibrary) }
    }).catch(e => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [filter, open])
  useEffect(() => { if (!open || !jobs.some(j => ['queued', 'running'].includes(j.state))) return; const timer = setInterval(() => load().catch(e => setError(e.message)), 8000); return () => clearInterval(timer) }, [open, jobs, load])
  const act = async fn => { setBusy(true); setError(''); try { await fn(); await load() } catch (e) { setError(e.message) } finally { setBusy(false) } }
  const toggle = (key, value) => setForm(f => ({ ...f, [key]: f[key].includes(value) ? f[key].filter(x => x !== value) : [...f[key], value] }))
  const changeFilter = (key, value) => setFilter(f => ({ ...f, [key]: value, page: 1 }))
  return <section className="collection-panel">
    <div className="collection-title"><div><h3>대량 수집 · 레퍼런스 라이브러리</h3><p>이번 푸드 조사 자료와 수집 작업을 모아보고, 선택한 자료를 캠페인에 연결합니다.</p></div><button type="button" className="secondary-button" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? '접기' : '대량 수집 열기'}</button></div>
    {open && <>
      <div className="collection-tabs"><button type="button" aria-pressed={tab === 'library'} onClick={() => setTab('library')}>레퍼런스 목록</button><button type="button" aria-pressed={tab === 'jobs'} onClick={() => setTab('jobs')}>수집 조건·진행 상황</button></div>
      {error && <p role="alert" className="collection-error">{error}</p>}{notice && <p role="status">{notice}</p>}
      {tab === 'jobs' ? <>
        <form className="collection-form" onSubmit={e => { e.preventDefault(); act(async () => { await collectionApi('', form); setNotice('서버에 작업을 저장했습니다. 화면을 닫아도 진행되며, 재접속하면 상태를 확인할 수 있습니다.') }) }}>
          <label>주제 (쉼표로 구분)<input required value={form.topics} onChange={e => setForm({ ...form, topics: e.target.value })} /></label>
          <fieldset><legend>국가</legend>{[['KR', '한국'], ['JP', '일본'], ['US', '미국'], ['CA', '캐나다'], ['GB', '영국'], ['AU', '호주']].map(([v, label]) => <label key={v}><input type="checkbox" checked={form.countries.includes(v)} onChange={() => toggle('countries', v)} />{label}</label>)}</fieldset>
          <fieldset><legend>플랫폼</legend>{['YouTube', 'Instagram', 'TikTok'].map(v => <label key={v}><input type="checkbox" checked={form.platforms.includes(v)} onChange={() => toggle('platforms', v)} />{v === 'Instagram' ? 'Instagram Reels' : v}</label>)}</fieldset>
          <div className="collection-filter"><label>플랫폼별 목표 개수<input type="number" min="1" max="1000" required value={form.target} onChange={e => setForm({ ...form, target: Number(e.target.value) })} /></label><label>최소 조회수<input type="number" min="0" step="1" required value={form.minViews} onChange={e => setForm({ ...form, minViews: Number(e.target.value) })} /></label><button className="primary-button" disabled={busy}>수집 시작</button></div>
          <p>선택 국가 전체를 합산한 플랫폼별 목표입니다. 기존 검증 자료를 재사용한 뒤 부족분을 검색합니다. 국가·조회수·180초 이하 길이가 확인되지 않은 결과는 제외하며, 공급원 한도나 결과 부족으로 목표에 못 미칠 수 있습니다. 검색어는 입력한 그대로 사용하므로 해외 주제는 현지 언어를 함께 입력해주세요.</p>
        </form>
        <div className="collection-jobs">{jobs.length === 0 && <p>저장한 수집 작업이 없습니다.</p>}{jobs.map(j => <article key={j.id}><div><strong>작업 #{j.id} · {states[j.state] || j.state}</strong><p>{j.criteria.topics.join(', ')} · {j.criteria.countries.join(', ')}</p><p>{Object.entries(j.counts).map(([p, n]) => `${p} ${n}/${j.criteria.target}개`).join(' · ')} · 기존 자료 재사용 {j.reused}개</p><p>검색 단위 {j.cursor}/{j.taskCount} · 조건 미확인 {j.rejected}건 · 중복 {j.duplicates}건</p><small>{j.message}</small></div><div>{['queued', 'running'].includes(j.state) && <button type="button" disabled={busy} onClick={() => act(() => collectionApi(`/${j.id}/pause`, {}))}>중단</button>}{j.resumable && <button type="button" disabled={busy} onClick={() => act(() => collectionApi(`/${j.id}/resume`, {}))}>이어서 수집</button>}</div></article>)}</div>
      </> : <>
        <form className="collection-filter" onSubmit={e => { e.preventDefault(); changeFilter('q', search) }}><label>라이브러리 검색<input value={search} onChange={e => setSearch(e.target.value)} placeholder="영상명·요약·주제" /></label><button type="submit">검색</button><label>국가<select aria-label="국가" value={filter.country} onChange={e => changeFilter('country', e.target.value)}><option value="">전체</option>{['KR', 'JP', 'US', 'CA', 'GB', 'AU'].map(v => <option key={v}>{v}</option>)}</select></label><label>플랫폼<select aria-label="플랫폼" value={filter.platform} onChange={e => changeFilter('platform', e.target.value)}><option value="">전체</option>{['YouTube', 'Instagram', 'TikTok'].map(v => <option key={v}>{v}</option>)}</select></label><label>포맷<select aria-label="포맷" value={filter.format} onChange={e => changeFilter('format', e.target.value)}><option value="">전체</option>{REFERENCE_FORMATS.map(v => <option key={v}>{v}</option>)}</select></label></form>
        <p>{library.total.toLocaleString()}개 · 20개씩 표시. 포맷은 잠정 분류이며 외부 집계는 실시간 공식 조회수와 다릅니다. {library.seedStatus?.message || 'YouTube 자료는 공식 API로 갱신한 뒤 표시합니다.'}</p>
        <div className="collection-attach"><span>선택 {selection.length}/6개</span><label>연결할 캠페인<select value={campaignId} onChange={e => setCampaignId(e.target.value)}><option value="">캠페인 선택</option>{campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><button type="button" disabled={!selection.length || !campaignId || busy} onClick={() => { try { onAttach(campaignId, selection); setSelection([]); setNotice('캠페인의 전략·촬영 가이드 입력에 연결했습니다. 캠페인에서 생성 또는 재생성하면 반영됩니다.') } catch (e) { setError(e.message) } }}>전략·가이드에 연결</button><button type="button" onClick={() => setSelection([])} disabled={!selection.length}>선택 해제</button></div>
        <div className="collection-list">{library.items.map(r => <article key={r.key}>{shortformReferenceThumbnail(r) && <img className={r.platform === 'YouTube' ? 'collection-thumbnail wide' : 'collection-thumbnail square'} src={shortformReferenceThumbnail(r)} alt="" loading="lazy" onError={e => { e.currentTarget.hidden = true }}/>}<label><input type="checkbox" checked={selection.some(x => x.key === r.key)} disabled={!selection.some(x => x.key === r.key) && selection.length >= 6} onChange={() => setSelection(s => s.some(x => x.key === r.key) ? s.filter(x => x.key !== r.key) : [...s, r])} /><strong>{r.title}</strong></label><div className="collection-meta">{r.platform} · {r.country} · {r.channel || r.channelTitle} · {r.views.toLocaleString()}회 · {r.duration}초 · {r.format}</div><p>{r.description || r.analysis}</p><small>{r.source} · 조회 기준 {r.viewsAsOf || r.collectedAt} · {r.countryBasis}</small><a href={r.url} target="_blank" rel="noreferrer">원본 보기 ↗</a>{onChooseReference && <div className="collection-planning-actions"><button type="button" onClick={() => onChooseReference('A', r)}>A · 형식으로 선택</button><button type="button" onClick={() => onChooseReference('B', r)}>B · 내용으로 선택</button></div>}</article>)}</div>
        {!library.items.length && <p>조건에 맞는 검증 자료가 없습니다. 필터를 변경하거나 수집 작업을 시작해주세요.</p>}
        <div className="collection-pagination"><button type="button" disabled={library.page <= 1} onClick={() => setFilter(f => ({ ...f, page: library.page - 1 }))}>이전</button><span>{library.page} / {Math.max(1, Math.ceil(library.total / 20))}</span><button type="button" disabled={library.page * 20 >= library.total} onClick={() => setFilter(f => ({ ...f, page: library.page + 1 }))}>다음</button></div>
      </>}
    </>}
  </section>
}
