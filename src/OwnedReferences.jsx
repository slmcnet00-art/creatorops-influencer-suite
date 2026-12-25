import { useEffect, useState } from 'react'
import { OwnedLibrary } from './OwnedLibrary.jsx'
import { ReferenceSearch } from './OwnedReferenceSearch.jsx'
import { ReferenceRemix } from './OwnedReferenceRemix.jsx'
import { QuickAnalysis } from './OwnedQuickAnalysis.jsx'

const PLATFORM = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', threads: 'Threads', facebook: 'Facebook', twitter: 'X', blog: '블로그', other: '기타' }
const TYPE = { shortform: '숏폼', image: '이미지·카드뉴스', article: '글' }
const EMPTY = { platform: 'instagram', contentType: 'shortform', url: '', title: '', creator: '', caption: '', transcript: '', notes: '', viewCount: '' }
const GUIDE = { hook_pattern: '후킹 구조', structure: '구성', 'viral_dna.emotion': '핵심 감정', 'viral_dna.proof_asset': '증거 장치', 'viral_dna.comment_trigger': '댓글 유발 장치', 'viral_dna.share_or_save_reason': '저장·공유 이유',
  'commercial_gate.fit_score': '상업 소재 적합도', 'commercial_gate.evergreen_market': '꾸준한 수요', 'commercial_gate.conversion_path': '전환 경로', 'commercial_gate.risk_notes': '상업 소재 주의점',
  'editorial_gate.fit_score': '비상업 소재 적합도', 'editorial_gate.series_potential': '시리즈 가능성', 'editorial_gate.follow_path': '팔로우 경로', 'editorial_gate.hook_variations': '훅 변형',
  script_template: '스크립트 틀', visual_guide: '촬영·편집 가이드', caption_guide: '캡션 규칙', cta_guide: '행동 유도', comment_intent_map: '예상 댓글과 대응', variant_factory: '변형안', adaptation_rules: '우리 브랜드에 적용할 때 규칙', risk_notes: '주의점' }
const count = value => value == null ? '미확인' : Number(value).toLocaleString('ko-KR')

function Detail({ id, brandId, canWrite, request, onChanged, onPlanPick }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(''), [confirming, setConfirming] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    request(`references/item?brandId=${encodeURIComponent(brandId)}&referenceId=${id}`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result) })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, id, request])
  const run = async (label, operation) => { if (busy) return; setBusy(label); setError(''); try { await operation() } catch (e) { setError(e.message) } finally { setBusy('') } }
  const analyze = () => run('analyze', async () => { const result = await request('references/analyze', { brandId, referenceId: id }); setData({ ...data, reference: result.reference }); onChanged('', false) })
  const archive = () => run('archive', async () => { await request('references/archive', { brandId, referenceId: id }); onChanged('레퍼런스를 보관함으로 옮겼습니다.', true) })
  if (!data) return <p className="iw-context" role={error ? 'alert' : undefined}>{error || '불러오는 중…'}</p>
  const ref = data.reference, hasSource = Boolean(ref.caption || ref.transcript || ref.notes)
  return <div className="or-detail">
    <dl className="os-detail">
      <dt>수치</dt><dd>조회 {count(ref.viewCount)} · 좋아요 {count(ref.likeCount)} · 댓글 {count(ref.commentCount)} · 공유 {count(ref.shareCount)}</dd>
      {ref.url && <><dt>원본</dt><dd><a href={ref.url} target="_blank" rel="noreferrer">{ref.url}</a></dd></>}
      <dt>캡션</dt><dd>{ref.caption || '미입력'}</dd>
      <dt>대본</dt><dd>{ref.transcript || '미입력'}</dd>
      <dt>메모</dt><dd>{ref.notes || '미입력'}</dd>
    </dl>
    {ref.guide ? <section className="or-guide" aria-label="제작 가이드"><h4>제작 가이드</h4>{ref.guide.text && <p>{ref.guide.text}</p>}
      <dl className="os-detail">{Object.entries(ref.guide.points).filter(([key]) => key !== 'production_prompt').map(([key, value]) => [<dt key={key}>{GUIDE[key] || key}</dt>, <dd key={key + ':v'}>{Array.isArray(value) ? value.join('\n') : value}</dd>])}</dl></section>
      : <p className="iw-context" role="status">아직 제작 가이드가 없습니다.{!hasSource ? ' 캡션·대본·메모 중 하나가 있어야 만들 수 있습니다.' : !data.analyzeEnabled ? ' 이 연결은 초안 생성을 허용하지 않아 여기서 만들 수 없습니다.' : ''}</p>}
    {error && <p role="alert" className="iw-alert">{error}</p>}
    {ref.contentType === 'shortform' && ref.url && canWrite && onPlanPick !== undefined && <section className="or-plan" aria-label="캠페인 기획에 쓰기"><h4>캠페인 기획에 쓰기</h4>
      {onPlanPick ? <><p className="iw-context">지금 선택한 캠페인의 숏폼 기획에서 이 영상을 형식(A) 또는 내용(B)의 기준으로 씁니다. 고르면 기획 화면으로 이동합니다.</p>
        <div className="iw-actions"><button type="button" className="iw-button" onClick={() => onPlanPick(ref, 'A')}>A 형식으로 선택</button><button type="button" className="iw-button" onClick={() => onPlanPick(ref, 'B')}>B 내용으로 선택</button></div></>
        : <p className="iw-context">위에서 캠페인을 먼저 선택하면 이 영상을 그 캠페인 기획의 A 형식·B 내용으로 고를 수 있습니다.</p>}</section>}
    {ref.contentType === 'shortform' && <ReferenceRemix key={id} referenceId={id} brandId={brandId} canWrite={canWrite} request={request}/>}
    {canWrite && <div className="iw-actions">
      {data.analyzeEnabled && hasSource && <button type="button" className="iw-button iw-primary" disabled={Boolean(busy)} onClick={analyze}>{busy === 'analyze' ? '가이드 만드는 중…' : ref.guide ? '가이드 다시 만들기' : '제작 가이드 만들기'}</button>}
      <span className="oi-spacer"/>
      {!confirming ? <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setConfirming(true)}>보관함으로</button>
        : <span className="op-confirm" role="group" aria-label="보관 확인">목록에서 빼고 보관할까요?<button type="button" className="iw-button op-danger" disabled={Boolean(busy)} onClick={archive}>{busy === 'archive' ? '옮기는 중…' : '보관'}</button><button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setConfirming(false)}>그만두기</button></span>}
    </div>}
  </div>
}

// The brand's reference lab: content worth learning from, and the production guide drawn from each.
export function OwnedReferences(props) {
  const [view, setView] = useState('library')
  return <>
    <div role="group" aria-label="레퍼런스 보기" className="oi-filter or-view">{[['library', '라이브러리'], ...(props.canWrite ? [['search', '새로 찾기']] : []), ['mine', '내 레퍼런스'], ...(props.canWrite ? [['analyze', '빠른 분석']] : [])].map(([id, label]) => <button type="button" key={id} aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}</div>
    {view === 'library' ? <OwnedLibrary {...props}/> : view === 'search' ? <ReferenceSearch {...props}/> : view === 'analyze' ? <QuickAnalysis {...props}/> : <MyReferences {...props}/>}
  </>
}

function MyReferences({ brandId, canWrite, request, onPlanPick }) {
  const [type, setType] = useState(''), [data, setData] = useState(null), [error, setError] = useState(''), [tick, setTick] = useState(0)
  const [form, setForm] = useState(null), [busy, setBusy] = useState(false), [saveError, setSaveError] = useState(''), [notice, setNotice] = useState(''), [openId, setOpenId] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    request(`references?brandId=${encodeURIComponent(brandId)}&contentType=${type}`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setData(result); setError('') } })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request, type, tick])
  const set = key => event => setForm({ ...form, [key]: event.target.value })
  const [lookup, setLookup] = useState({ busy: false, message: '' })
  const fill = async () => { if (lookup.busy) return; setLookup({ busy: true, message: '' })
    try { const found = await request(`references/lookup?brandId=${encodeURIComponent(brandId)}&url=${encodeURIComponent(form.url.trim())}`)
      // Only empty fields are filled; what was typed stays.
      setForm(current => current && ({ ...current, platform: found.platform, contentType: found.contentType, title: current.title || found.title, creator: current.creator || found.creator, caption: current.caption || found.caption, transcript: current.transcript || found.transcript, viewCount: current.viewCount !== '' ? current.viewCount : found.viewCount == null ? '' : String(found.viewCount) }))
      setLookup({ busy: false, message: [found.title ? '정보를 불러왔습니다.' : '제목을 찾지 못했습니다. 직접 입력해주세요.', found.viewCount == null ? '조회수는 확인되지 않았습니다.' : '', ...found.warnings].filter(Boolean).join(' ') })
    } catch (e) { setLookup({ busy: false, message: e.message }) } }
  const save = async event => { event.preventDefault(); if (busy) return; setBusy(true); setSaveError('')
    try { const { viewCount, ...rest } = form; await request('references', { brandId, ...rest, url: rest.url.trim(), ...(viewCount === '' ? {} : { viewCount: Math.max(0, Math.floor(Number(viewCount) || 0)) }) }); setForm(null); setNotice('레퍼런스를 저장했습니다.'); setTick(value => value + 1) } catch (e) { setSaveError(e.message) } finally { setBusy(false) } }
  return <section className="op" aria-label="레퍼런스 랩">
    <div className="oi-toolbar"><div role="group" aria-label="콘텐츠 유형" className="oi-filter">{[['', '전체'], ...Object.entries(TYPE)].map(([id, label]) => <button type="button" key={id} aria-pressed={type === id} onClick={() => { setType(id); setOpenId(null) }}>{label}</button>)}</div><span className="oi-spacer"/>
      {canWrite && !form && data && <button type="button" className="iw-button iw-primary" onClick={() => { setForm(EMPTY); setNotice(''); setSaveError('') }}>레퍼런스 추가</button>}</div>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}</p>}
    {form && <section className="wc-card op-new" aria-label="레퍼런스 추가">
      <div className="wc-card-head"><h2>레퍼런스 추가</h2><span className="oi-spacer"/><button type="button" className="iw-button" onClick={() => setForm(null)}>닫기</button></div>
      <form className="op-editor op-pad" onSubmit={save}>
        <label>플랫폼<select value={form.platform} onChange={set('platform')}>{Object.entries(PLATFORM).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label>콘텐츠 유형<select value={form.contentType} onChange={set('contentType')}>{Object.entries(TYPE).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label>원본 주소<input type="url" value={form.url} maxLength={2000} placeholder="https://" pattern="https://.*" onChange={set('url')}/></label>
        <span className="or-lookup ob-wide"><button type="button" className="iw-button" disabled={lookup.busy || !/^https:\/\/\S+$/.test(form.url.trim())} onClick={fill}>{lookup.busy ? '불러오는 중…' : '주소에서 정보 불러오기'}</button><small>{lookup.message || 'YouTube·TikTok·Instagram 주소의 제목·계정·조회수를 채웁니다. 저장 전에 확인하세요.'}</small></span>
        <label>제목<input value={form.title} maxLength={300} onChange={set('title')}/><small>주소나 제목 중 하나는 필요합니다.</small></label>
        <label>만든 사람·채널<input value={form.creator} maxLength={200} onChange={set('creator')}/></label>
        <label>조회수 (아는 경우)<input type="number" min={0} value={form.viewCount} onChange={set('viewCount')}/><small>비워두면 미확인으로 남습니다.</small></label>
        <label>캡션<textarea rows={3} value={form.caption} maxLength={5000} onChange={set('caption')}/></label>
        <label>대본<textarea rows={4} value={form.transcript} maxLength={20000} onChange={set('transcript')}/></label>
        <label>메모 (왜 좋은 자료인지)<textarea rows={2} value={form.notes} maxLength={5000} onChange={set('notes')}/></label>
        {saveError && <p role="alert" className="iw-alert">{saveError}</p>}
        <div className="iw-actions"><button type="submit" className="iw-button iw-primary" disabled={busy || !(form.url.trim() || form.title.trim())}>{busy ? '저장 중…' : '레퍼런스 저장'}</button></div>
      </form></section>}
    <div className="iw-table-wrap"><table><thead><tr><th>자료</th><th>플랫폼·유형</th><th>조회수</th><th>상태</th><th><span className="visually-hidden">열기</span></th></tr></thead><tbody>
      {(data?.references || []).map(row => { const open = openId === row.id; return [
        <tr key={row.id}><td><strong>{row.title || '제목 없음'}</strong><small>{row.creator || '만든 사람 미입력'}</small></td><td>{PLATFORM[row.platform] || row.platform}<small>{TYPE[row.contentType] || row.contentType}</small></td><td>{count(row.viewCount)}</td>
          <td><span className={`wc-chip wc-chip-${row.status === 'analyzed' ? 'ok' : 'type'}`}>{row.status === 'analyzed' ? '가이드 있음' : '저장됨'}</span></td>
          <td><button type="button" className="iw-button" aria-expanded={open} onClick={() => { setOpenId(open ? null : row.id); setNotice('') }}>{open ? '닫기' : '보기'}</button></td></tr>,
        open && <tr key={row.id + ':detail'} className="op-editor-row"><td colSpan={5}><Detail key={row.id} id={row.id} brandId={brandId} canWrite={canWrite} request={request} onPlanPick={onPlanPick} onChanged={(message, close) => { if (close) setOpenId(null); setNotice(message); setTick(value => value + 1) }}/></td></tr>,
      ] })}
    </tbody></table>
      {!data && !error && <div className="iw-empty"><p>불러오는 중…</p></div>}
      {data && !data.references.length && <div className="iw-empty"><h3>저장된 레퍼런스가 없습니다</h3><p>참고할 콘텐츠의 주소와 캡션·대본을 저장해두면 제작 가이드로 바꿀 수 있습니다.</p></div>}
    </div>
    {data?.hasMore && <p className="iw-context">최근 100건만 표시합니다.</p>}
  </section>
}
