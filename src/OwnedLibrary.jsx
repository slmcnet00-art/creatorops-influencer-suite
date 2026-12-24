import { useEffect, useState } from 'react'
import { ExternalLink, Film } from 'lucide-react'

const PLATFORM = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' }
const count = value => (value == null ? '미확인' : Number(value).toLocaleString('ko-KR'))
const day = value => { const time = value ? new Date(value) : null; return time && !Number.isNaN(time.getTime()) ? time.toLocaleDateString('ko-KR') : '미확인' }

function Thumb({ entry }) {
  const [failed, setFailed] = useState(false)
  return <div className="ol-thumb">
    {entry.thumbnail && !failed ? <img src={entry.thumbnail} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)}/> : <span className="ol-thumb-empty"><Film size={22} aria-hidden="true"/>미리보기 미확인</span>}
    <span className="ol-views"><small>영상 조회수</small>{count(entry.views)}</span>
  </div>
}

// The shared reference gallery (and the brand's own library). Cards can be copied into the brand's reference lab.
export function OwnedLibrary({ brandId, canWrite, request, onSaved }) {
  const [filter, setFilter] = useState({ scope: 'public', category: '', platform: '', sort: 'views', page: 1, q: '' }), [search, setSearch] = useState('')
  const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(null), [saved, setSaved] = useState({}), [saveError, setSaveError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    request('library?' + new URLSearchParams({ brandId: String(brandId), ...filter, page: String(filter.page) }), undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setData(result); setError('') } })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request, filter])
  const change = patch => setFilter(current => ({ ...current, page: 1, ...patch }))
  const save = async entry => { if (busy !== null) return; setBusy(entry.entryId); setSaveError('')
    try { const result = await request('library/save', { brandId, entryId: entry.entryId }); setSaved(current => ({ ...current, [entry.entryId]: result.existing ? '이미 내 레퍼런스에 있음' : '내 레퍼런스에 저장됨' })); onSaved?.() } catch (e) { setSaveError(e.message) } finally { setBusy(null) } }
  const label = key => data?.categories.find(category => category.key === key)?.label || '미분류'
  return <section className="ol" aria-label="레퍼런스 라이브러리">
    <div className="oi-toolbar"><div role="group" aria-label="라이브러리 범위" className="oi-filter">{[['public', '공용 라이브러리'], ['brand', '브랜드 라이브러리']].map(([id, text]) => <button type="button" key={id} aria-pressed={filter.scope === id} onClick={() => change({ scope: id, category: '' })}>{text}</button>)}</div>
      <span className="oi-spacer"/>
      <form className="ol-search" role="search" onSubmit={event => { event.preventDefault(); change({ q: search.trim() }) }}><input value={search} maxLength={100} placeholder="제목·계정 검색" aria-label="제목·계정 검색" onChange={event => setSearch(event.target.value)}/><button type="submit" className="iw-button">검색</button></form>
      <label className="ol-select">플랫폼<select value={filter.platform} onChange={event => change({ platform: event.target.value })}><option value="">전체</option>{Object.entries(PLATFORM).map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>
      <label className="ol-select">정렬<select value={filter.sort} onChange={event => change({ sort: event.target.value })}><option value="views">조회수순</option><option value="newest">최근 추가순</option></select></label></div>
    {data && <div role="group" aria-label="분류" className="oi-filter ol-categories"><button type="button" aria-pressed={filter.category === ''} onClick={() => change({ category: '' })}>전체 {data.categories.reduce((sum, category) => sum + category.count, 0).toLocaleString('ko-KR')}</button>
      {data.categories.filter(category => category.count > 0 || category.key === filter.category).map(category => <button type="button" key={category.key} aria-pressed={filter.category === category.key} onClick={() => change({ category: category.key })}>{category.label} {category.count.toLocaleString('ko-KR')}</button>)}</div>}
    {error && <p role="alert" className="iw-alert">{error}</p>}{saveError && <p role="alert" className="iw-alert">{saveError}</p>}
    {!data && !error && <div className="iw-empty"><p>불러오는 중…</p></div>}
    {data && !data.entries.length && <div className="iw-empty"><h3>{filter.scope === 'public' ? '조건에 맞는 공용 자료가 없습니다' : '브랜드 라이브러리에 자료가 없습니다'}</h3><p>{filter.q || filter.category || filter.platform ? '검색어나 분류를 바꿔 보세요.' : filter.scope === 'brand' ? '공용 라이브러리의 자료를 내 레퍼런스로 저장해 활용할 수 있습니다.' : ''}</p></div>}
    {data && data.entries.length > 0 && <ul className="ol-grid">{data.entries.map(entry => <li key={entry.entryId} className="ol-card">
      <Thumb entry={entry}/>
      <div className="ol-body">
        <p className="ol-meta"><strong className={`ol-platform ol-${entry.platform}`}>{PLATFORM[entry.platform] || entry.platform}</strong> {label(entry.category)}</p>
        <h4>{entry.title || '제목 없음'}</h4>
        <p className="ol-sub">{[entry.creator, entry.country].filter(Boolean).join(' · ') || '계정 미확인'}</p>
        {entry.format && <details className="ol-format"><summary>{entry.format}{entry.curated ? '' : ' · 잠정 분류'}</summary>{entry.formatReason && <p>{entry.formatReason}</p>}</details>}
        <dl className="ol-dates"><div><dt>업로드 날짜</dt><dd>{day(entry.publishedOn)}{entry.publishedOn && entry.publishedExternal ? ' · 외부 집계' : ''}</dd></div><div><dt>집계 기준일</dt><dd>{day(entry.metricsCheckedAt)}</dd></div><div><dt>라이브러리 추가</dt><dd>{day(entry.addedAt)}</dd></div></dl>
        <div className="ol-actions">
          {canWrite && (saved[entry.entryId] ? <span role="status" className="ol-saved">{saved[entry.entryId]}</span> : <button type="button" className="iw-button iw-primary" disabled={busy !== null} onClick={() => save(entry)}>{busy === entry.entryId ? '저장 중…' : '내 레퍼런스로 저장'}</button>)}
          {entry.url && <a className="iw-button" href={entry.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} aria-hidden="true"/> 원본 보기</a>}
        </div>
      </div></li>)}</ul>}
    {data && data.pages > 1 && <nav className="ol-pages" aria-label="페이지"><button type="button" className="iw-button" disabled={data.page <= 1} onClick={() => setFilter(current => ({ ...current, page: data.page - 1 }))}>이전</button><span>{data.page} / {data.pages} · 총 {data.total.toLocaleString('ko-KR')}개</span><button type="button" className="iw-button" disabled={data.page >= data.pages} onClick={() => setFilter(current => ({ ...current, page: data.page + 1 }))}>다음</button></nav>}
    <p className="iw-context">조회수는 수집 시점의 값이며 확인되지 않은 값은 미확인으로 표시합니다. "내 레퍼런스로 저장"하면 내 레퍼런스 목록에서 가이드를 만들어 초안에 쓸 수 있습니다.</p>
  </section>
}
