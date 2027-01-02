import { useEffect, useMemo, useState } from 'react'
import { contentflowClickHandler } from './contentflowOpen.js'
import { campaignProgress, validContactEmail } from '../shared/campaignProgress.js'
import { SectionTabs } from './WorkspaceChrome.jsx'
import CollaborationTable from './CollaborationTable.jsx'
import { OwnedInbox } from './OwnedInbox.jsx'
import OwnedAutomations from './OwnedAutomations.jsx'
import OwnedAccounts from './OwnedAccounts.jsx'
import OwnedMetricool from './OwnedMetricool.jsx'
import OwnedConnection from './OwnedConnection.jsx'
import { OwnedPosts, OwnedReview } from './OwnedPosts.jsx'
import { OwnedDraftPanel } from './OwnedDraft.jsx'
import { OwnedSeo } from './OwnedSeo.jsx'
import { OwnedBatches } from './OwnedBatches.jsx'
import { OwnedFormats } from './OwnedFormats.jsx'
import { OwnedBulkUpload } from './OwnedBulkUpload.jsx'
import { OwnedPerformance } from './OwnedPerformance.jsx'
import { OwnedAvatars } from './OwnedAvatars.jsx'
import { OwnedAutoScan } from './OwnedAutoScan.jsx'
import { OwnedReferences } from './OwnedReferences.jsx'
import { OwnedStrategy } from './OwnedStrategy.jsx'
import { ArrowRight, Film, Users, Link2, ExternalLink, BookOpen, Check, TriangleAlert, LayoutGrid, ShieldCheck, CalendarClock, MessagesSquare, Wrench } from 'lucide-react'
import { getAuthenticatedApiHeaders } from './backendSync.js'
import { selectedShortformPlan, guidePlanStatus, strategyPlanStatus } from '../shared/shortformGuideLink.js'
import { uniqueWorkflowReferences } from '../shared/contentWorkflow.js'
import { productionBoard, mergeProductionPage, hasMoreProductionPages, productionPostMetrics, productionQueryState, sharedPerformanceSummary, publicContentLink, performanceObservedAt, productionVersionLabel } from '../shared/integratedWorkspace.js'
import './integratedWorkspace.css'

const api = import.meta.env.VITE_CREATOROPS_API_BASE_URL || ''
const titles = { home: '콘텐츠 운영', plan: '콘텐츠 기획·전략', owned: '자체 제작', collaboration: '인플루언서 협업', references: '공유 레퍼런스', connection: '제작 브랜드 연결', brand: '브랜드·제품 정보' }
// The owned screen keeps five everyday tabs; replies and the production tools sit one level down.
const OWNED_SUB = { posts: [['posts', '예약 목록'], ['bulk', '대량 올리기'], ['performance', '성과표']], inbox: [['dm', 'DM'], ['comment', '댓글'], ['flows', '자동 응답 규칙']], tools: [['formats', '영상 틀'], ['batch', '대량 제작'], ['avatar', '아바타'], ['lab', '레퍼런스 랩'], ['strategy', '채널 전략'], ['autoscan', '폴더 자동 스캔'], ['seo', '검색 순위']] }
const subtitles = { owned: '확정한 기획에서 만든 숏폼·이미지·글의 진행 상황과 자체 채널 응대를 관리합니다.', collaboration: '발굴부터 업로드 확인까지 한 화면에서 이어집니다.', plan: '레퍼런스를 고르고 두 실행 영역이 함께 쓰는 기획을 만듭니다.' }
// "업로드 마감 5월 28일 · D-12" from the campaign's saved date; nothing when no date is saved.
function dueLabel(campaign) {
  // A campaign's single legacy `deadline` is its recruiting deadline (as the report and settings read it), not the upload date.
  const upload = campaign?.schedule?.uploadDue, raw = upload || campaign?.schedule?.recruitEnd || campaign?.deadline, label = upload ? '업로드 마감' : '모집 마감'
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(raw || ''))
  if (!match) return raw ? `${label} ${raw}` : ''
  const today = new Date(Date.now() + 9 * 3600e3), days = Math.round((Date.UTC(+match[1], +match[2] - 1, +match[3]) - Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) / 864e5)
  return `${label} ${+match[2]}월 ${+match[3]}일 · ${days > 0 ? `D-${days}` : days === 0 ? 'D-DAY' : `${-days}일 지남`}`
}
async function request(path, body, signal) {
  const response = await fetch(api + '/unified/' + path, { method: body ? 'POST' : 'GET', headers: await getAuthenticatedApiHeaders(), ...(body ? { body: JSON.stringify(body) } : {}), signal })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw Error(payload.message || '연결 상태를 확인하지 못했습니다. 다시 시도해주세요.')
  return payload.data ? { ...payload.data, reused: payload.reused } : payload
}
function Source({ role, reference, onBrowse }) {
  return <section className="iw-source"><div className="iw-source-role">{role} · {role === 'A' ? '영상 형식' : '내용·전개'}</div><h3>{reference?.title || '선택한 영상이 없습니다'}</h3><p>{reference?.platform || '라이브러리에서 근거가 될 영상을 선택하세요.'}</p>{reference?.url && <a href={reference.url} target="_blank" rel="noreferrer">원본 확인 <ExternalLink size={13}/></a>}<button type="button" onClick={onBrowse}>{reference ? '선택·분석 확인' : '레퍼런스 선택'}<ArrowRight size={14}/></button></section>
}
export function ProductionCard({ row, versionLabel, onGenerate, onView, onManage }) {
  const original = publicContentLink(row.url), observed = performanceObservedAt(row)
  return <article className="iw-job"><div className="iw-job-meta"><span>{row.format}</span><span>{row.statusLabel}</span></div><h4>{row.title || '제목 미입력'}</h4>
    <p className="iw-record-label">{[row.recordLabel,row.sourceLabel].filter(Boolean).join(' · ') || '기록 번호 미확인'}</p>
    {versionLabel && <small>{versionLabel}</small>}
    {row.conditionsLabel && <p className="iw-record-conditions">{row.conditionsLabel}</p>}
    {row.createdAt && <time dateTime={row.createdAt}>저장 {new Date(row.createdAt).toLocaleString('ko-KR')}</time>}
    {row.sourceKey && <small>공통 기획 연결됨</small>}{row.scheduledAt && <small>예약 {row.scheduledAt}</small>}
    {row.recordKind === 'post' && <p>{productionPostMetrics(row).map(metric => `${metric.label} ${metric.value === null ? '미확인' : metric.value.toLocaleString('ko-KR')}`).join(' · ')}</p>}
    {row.recordKind === 'post' && <small>{observed ? <>수치 확인 <time dateTime={observed}>{new Date(observed).toLocaleString('ko-KR')}</time></> : '수치 확인 시점·시간대 미확인'}</small>}
    {row.recordKind === 'post' && original && <a href={original} target="_blank" rel="noreferrer">게시 원본 열기 <ExternalLink size={13}/></a>}
    <div className="iw-job-footer">{row.recordKind === 'plan' && onGenerate && <button type="button" onClick={() => onGenerate(row)}>초안 만들기<ArrowRight size={14}/></button>}{row.recordKind === 'draft' && ['shortform','image','article'].includes(row.contentType) && onView && <button type="button" onClick={() => onView(row)}>내용 보기<ArrowRight size={14}/></button>}{row.recordKind === 'post' && onManage && <button type="button" onClick={() => onManage(row)}>예약·발행 관리<ArrowRight size={14}/></button>}</div></article>
}
export function PerformanceSummary({ lanes, ownedState, page }) {
  const labels = {views:'조회수',likes:'좋아요',comments:'댓글',shares:'공유',saves:'저장'}
  return <section className="iw-performance" aria-label="공유 성과 요약"><div className="iw-section-heading"><div><h2>콘텐츠 성과</h2><p>현재 불러온 콘텐츠의 확인된 수치입니다. 각 영역의 조회 범위와 수집률을 함께 확인하세요.</p></div></div><div className="iw-performance-lanes">{lanes.map(lane => {
    const unavailable = lane.id === 'owned' && ownedState
    return <section key={lane.id}><h3>{lane.id === 'owned' ? '자체 제작 · 발행 완료' : '인플루언서 협업 · 등록 업로드'}</h3><p className="iw-context">{unavailable || `${lane.count.toLocaleString('ko-KR')}개 콘텐츠 · ${lane.id === 'owned' ? `제작 기록 ${page}페이지와 이어 불러온 발행 기록` : '불러온 업로드 목록'}${lane.duplicates ? ` · 중복 ${lane.duplicates}건 제외` : ''}`}</p>{!unavailable && !lane.count ? <p className="iw-context">{lane.id === 'owned' ? '아직 발행된 콘텐츠가 없습니다. 발행되면 조회·좋아요·댓글이 여기에 표시됩니다.' : '아직 등록된 업로드가 없습니다. 업로드를 등록하면 수치가 여기에 표시됩니다.'}</p> : <dl>{Object.entries(lane.metrics).map(([field,metric]) => <div key={field}><dt>{labels[field]}</dt><dd>{unavailable ? '—' : metric.value === null ? '미확인' : metric.value.toLocaleString('ko-KR')}</dd><small>{unavailable ? '조회 후 표시' : `${metric.known}/${metric.total}개 확인`}</small></div>)}</dl>}<p className="iw-context">{unavailable ? '전체 실적을 확인한 상태가 아닙니다.' : <>원본 링크 {lane.linked}/{lane.count}개 · 수집 시점 {lane.dated}/{lane.count}개 확인{lane.oldest && <><br/>{new Date(lane.oldest).toLocaleString('ko-KR')}{lane.latest !== lane.oldest && ` ~ ${new Date(lane.latest).toLocaleString('ko-KR')}`}</>}</>}</p></section>
  })}</div><p className="iw-context">같은 영상의 여러 관측값은 최신 확인 기록 하나를 사용합니다. 협업·자체 제작 수치는 영역별로 표시하며, 중복 시청자를 제거한 도달 인원이나 매출로 환산하지 않습니다.</p></section>
}
// A creator's email, editable in place: a missing address is the usual reason outreach cannot go out.
function ContactCell({ creator, canWrite, onSave }) {
  const [draft, setDraft] = useState('')
  if (creator.contactEmail) return creator.contactEmail
  if (!canWrite || !onSave) return '미입력'
  return <form className="wc-inline-email" onSubmit={event => { event.preventDefault(); if (validContactEmail(draft)) { onSave(creator.id, draft.trim()); setDraft('') } }}>
    <input type="email" aria-label={`${creator.name} 이메일`} placeholder="이메일 입력" value={draft} onChange={event => setDraft(event.target.value)}/>
    <button type="submit" className="iw-button" disabled={!validContactEmail(draft)}>저장</button>
  </form>
}
export default function IntegratedWorkspace({ brand, campaigns, campaign, canWrite, canReadContent, canReport, onCampaign, onOpenCampaign, onPlan, onReferences, onReference, onReport, onStrategy, onSaveBrand, onExecutionMode, strategyBusy, onBeforeExecute, syncStatus, onGroups, onViewChange, onDiscovery, onMessages, onDashboard, collaborators = [], recruited = [], trackedPosts = [], outreach = [], onSaveContact, onPrepareOutreach, onTracking, hasGlobalContext = false, collaborationTabs = null, documentCollector, initialView = 'home' }) {
  const [localView, setLocalView] = useState(initialView)
  const view = onViewChange ? initialView : localView
  const campaignScope = campaign?.id == null ? '' : String(campaign.id)
  const [remoteResult, setRemote] = useState(null), [requestLoading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false)
  const [pagination, setPagination] = useState({scope:campaignScope,page:1}), [refresh, setRefresh] = useState(0), [boardView, setBoardView] = useState('board'), [draftTarget, setDraftTarget] = useState(null)
  const [continuation, setContinuation] = useState(null), [tabCounts, setTabCounts] = useState(null)
  const {remote,page,continuation:activeContinuation} = productionQueryState(campaignScope,remoteResult,pagination,continuation)
  const loading = canReadContent && (requestLoading || (!remote && !error))
  const [brief, setBrief] = useState(() => ({ ...(brand.brief || {}) }))
  const chosen = selectedShortformPlan(campaign || {})
  const references = uniqueWorkflowReferences(campaign, remote?.references)
  const picks = { ...Object.fromEntries((chosen?.input?.references || []).map(r => [r.role, r])), ...(campaign?.shortformDraft?.references || {}) }
  const stages = productionBoard(remote || {}, campaign?.id)
  const rowCount = stages.reduce((n, group) => n + group.rows.length, 0)
  const changeView = value => { setLocalView(value); onViewChange?.(value); setNotice(''); setError('') }
  useEffect(() => {
    if (!canReadContent) return
    const controller = new AbortController()
    request(`workspace?brandId=${encodeURIComponent(brand.id)}&page=${page}${campaignScope ? '&campaignId='+encodeURIComponent(campaignScope) : ''}${activeContinuation ? '&'+(activeContinuation.kind === 'posts' ? 'postCursor' : 'draftCursor')+'='+encodeURIComponent(activeContinuation.cursor) : ''}`, undefined, controller.signal).then(data => { if (controller.signal.aborted) return; const result = activeContinuation ? mergeProductionPage(activeContinuation.baseline, data, activeContinuation.kind) : data; setRemote({...result,_campaignScope:campaignScope}); setPagination(current => current.scope === campaignScope ? current : {scope:campaignScope,page}); setError('') }).catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [brand.id, canReadContent, page, refresh, activeContinuation, campaignScope])
  const linked = Boolean(remote?.connected)
  // Waiting-work counts for the tab labels; refreshed when the tab changes so finished work drops off.
  useEffect(() => {
    if (!linked || view !== 'owned') return
    const controller = new AbortController()
    request(`counts?brandId=${encodeURIComponent(brand.id)}`, undefined, controller.signal).then(data => { if (!controller.signal.aborted) setTabCounts({ brandId: brand.id, ...data }) }).catch(() => {})
    return () => controller.abort()
  }, [brand.id, linked, view, boardView, refresh])
  const waiting = key => linked && tabCounts?.brandId === brand.id ? tabCounts[key] : null
  const refreshData = () => { setContinuation(null); setLoading(true); setRefresh(v => v + 1) }
  const changePage = value => { setContinuation(null); setRemote(null); setLoading(true); setPagination({scope:campaignScope,page:value}) }
  const run = async operation => { if (busy) return; setBusy(true); setError(''); setNotice(''); try { await operation() } catch (e) { setError(e.message) } finally { setBusy(false) } }
  const send = () => run(async () => { await onBeforeExecute?.(); const result = await request('plans/dispatch', { brandId: brand.id, campaignId: campaign.id, planId: chosen.id }); changeView('owned'); setNotice(result.reused ? '이미 전달된 같은 기획을 불러왔습니다.' : '선택 기획을 제작 초안으로 전달했습니다.'); refreshData() })
  const button = (label, fn, primary = false, disabled = false) => <button type="button" className={primary ? 'iw-button iw-primary' : 'iw-button'} disabled={busy || disabled} onClick={fn}>{label}</button>
  const guideCount = collaborators.filter(c => campaign?.individualContentGuides?.[c.id]?.guide).length
  const staleGuideCount = collaborators.filter(c => guidePlanStatus(campaign || {}, campaign?.individualContentGuides?.[c.id]).state === 'stale').length
  const ownedCounts = remote?.connected ? Object.fromEntries(stages.map(group => [group.id, group.rows.filter(row => row.recordKind !== 'plan').length])) : null
  const progress = campaignProgress({ campaign, planChosen: Boolean(chosen), collaborators, outreach, recruited, trackedPosts, guideCount, staleGuideCount, owned: ownedCounts })
  const goTo = target => ({ plan: () => changeView('plan'), collaboration: () => changeView('collaboration'), owned: () => changeView('owned'), discovery: onDiscovery, messages: onMessages, guides: () => onOpenCampaign(campaign, 'strategy'), tracking: onTracking || (() => onOpenCampaign(campaign, 'tracking')) })[target]?.()
  const ownedGroup = Object.keys(OWNED_SUB).find(group => OWNED_SUB[group].some(([id]) => id === boardView)) || boardView
  const pickBoard = value => { setBoardView(OWNED_SUB[value]?.[0][0] || value); setNotice(''); setError('') }
  const mainTodo = progress.todos.find(todo => todo.tone !== 'danger') || progress.todos[0]
  const openContentflow = useMemo(() => contentflowClickHandler(remote?.connected && canWrite ? brand.id : null), [remote?.connected, canWrite, brand.id])
  const connection = <button type="button" className={`iw-connection ${remote?.connected ? 'is-connected' : ''}`} onClick={() => changeView('connection')}><Link2 size={14}/>{loading ? '연결 확인 중' : error ? '연결 확인 필요' : remote?.connected ? `제작 연결 · ${remote.brandName}` : '제작 브랜드 연결'}</button>
  const planPanel = <section className="iw-plan-summary"><div><span className="iw-status">공통 기획</span><h2>{chosen?.plan?.title || '아직 선택한 촬영 기획이 없습니다'}</h2><p>{chosen ? `저장 버전 ${chosen.id} · 원본 ${(chosen.input?.references || []).length}개` : '레퍼런스를 선택하고 촬영 기획을 저장하면 두 실행 영역에 같은 버전이 전달됩니다.'}</p></div>{button(chosen ? '기획·촬영 패키지 열기' : '촬영 기획 만들기', () => onPlan(campaign), true, !campaign || !canWrite)}</section>
  const ownedState = !canReadContent ? '제작 데이터 조회 권한 필요' : error ? '제작 데이터 확인 실패' : loading ? '제작 데이터 확인 중' : !remote?.connected ? '제작 브랜드 연결 필요' : ''
  const performance = canReport && <PerformanceSummary lanes={sharedPerformanceSummary({campaignId:campaign?.id,trackedPosts,remote:ownedState ? {} : remote})} ownedState={ownedState} page={page}/>

  return <section className="iw-workspace" aria-label="통합 콘텐츠 작업 화면" onClickCapture={openContentflow}>
    <header className="iw-header"><div><h1>{view === 'home' && campaign ? campaign.name : titles[view] || '콘텐츠 운영'}</h1><p className="iw-context">{view === 'home' ? (campaign ? [dueLabel(campaign), campaign.product || brand.brief?.product].filter(Boolean).join(' · ') || brand.name : '캠페인을 선택하거나 새로 만들어 시작하세요.') : subtitles[view] || `${brand.name}${campaign ? ` / ${campaign.name}` : ''}`}</p></div>
      <div className="iw-header-actions">{view === 'home' ? <>{hasGlobalContext && campaign && button('캠페인 설정', () => onOpenCampaign(campaign, 'overview'))}{campaign && mainTodo && button(mainTodo.title, () => goTo(mainTodo.target), true)}</>
        : view === 'owned' ? <>{connection}{campaign && chosen && remote?.connected && button('선택한 기획 제작으로 보내기', send, true, !canWrite)}</>
        : <>{connection}{hasGlobalContext && campaign && button('캠페인 설정·견적', () => onOpenCampaign(campaign, 'overview'))}{canWrite && button('브랜드 정보', () => changeView('brand'))}</>}</div></header>
    {!hasGlobalContext && <div className="iw-contextbar"><label>현재 캠페인<select aria-label="현재 캠페인" value={campaign?.id ?? ''} onChange={e => { setPagination({scope:e.target.value,page:1}); setContinuation(null); setLoading(true); setError(''); setNotice(''); onCampaign(e.target.value) }}><option value="">캠페인 선택</option>{campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>{campaign && <><span className="iw-status">{({ influencer: '인플루언서 협업', owned: '자체 제작', hybrid: '협업 + 자체 제작' })[campaign.executionMode || 'influencer']}</span>{button('캠페인 설정·견적', () => onOpenCampaign(campaign, 'overview'))}</>}</div>}
    {syncStatus && !hasGlobalContext && <p role={['error','conflict'].includes(syncStatus.mode) ? 'alert' : 'status'} className={['error','conflict'].includes(syncStatus.mode) ? 'iw-alert' : 'iw-context'}>{syncStatus.label}{['error','conflict','auth'].includes(syncStatus.mode) ? ' · '+syncStatus.detail : ''}</p>}
    {error && <div role="alert" className="iw-alert">{error}{button('다시 확인', refreshData)}</div>}{notice && <p role="status" className="iw-notice">{notice}</p>}

    {view === 'home' && <>
      {campaign && <section className="wc-card" aria-label="캠페인 진행 단계"><div className="wc-card-head"><h2>진행 단계</h2></div>
        <ol className="wc-steps">{progress.steps.map((step, index) => <li className="wc-step" data-state={step.state} key={step.id}><div className="wc-step-dot">{step.state === 'done' ? <Check size={15} aria-label="완료"/> : index + 1}</div><strong>{step.title}</strong><span>{step.detail}</span></li>)}</ol>
        {progress.blocked && <div className="wc-callout" role="alert"><TriangleAlert size={16} aria-hidden="true"/><span style={{flex:1}}>{progress.blocked.message}</span>{button(progress.blocked.action, () => goTo(progress.blocked.target))}</div>}
      </section>}
      <div className="iw-home-grid">
      {campaign && <section className="wc-card" aria-label="지금 할 일"><div className="wc-card-head"><h2>지금 할 일</h2><span className="wc-chip wc-chip-info">{progress.todos.length}</span></div>
        {progress.todos.length ? <ul className="wc-todo">{progress.todos.map(todo => <li key={todo.id}><button type="button" onClick={() => goTo(todo.target)}><strong>{todo.title}</strong><small>{todo.where}</small></button><span className={`wc-chip wc-chip-${todo.tone}`}>{({ danger: '막힘', warn: '재검토', info: '대기' })[todo.tone]}</span></li>)}</ul> : <p className="wc-todo-empty">지금 처리할 일이 없습니다.</p>}
      </section>}
      <div className="iw-home-side">
        <section className="wc-card" aria-label="인플루언서 협업 요약"><div className="wc-card-head"><h2><Users size={16} aria-hidden="true"/> 인플루언서 협업</h2><button type="button" className="iw-open" onClick={() => changeView('collaboration')}>열기<ArrowRight size={14}/></button></div>
          <dl className="iw-stats">{[['후보', progress.counts?.candidates], ['발송', progress.counts?.contacted], ['확정', progress.counts?.confirmed], ['업로드', progress.counts?.uploaded ?? trackedPosts.length]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{campaign ? value ?? 0 : '—'}</dd></div>)}</dl>
          {guideCount > 0 && <p className="iw-stats-note">개인별 가이드 {guideCount}건{staleGuideCount > 0 ? ` · 재검토 ${staleGuideCount}건` : ''}</p>}</section>
        {canReadContent && <section className="wc-card" aria-label="자체 제작 요약"><div className="wc-card-head"><h2><Film size={16} aria-hidden="true"/> 자체 제작 {!loading && <span className={`wc-chip wc-chip-${remote?.connected ? 'ok' : 'type'}`}>{remote?.connected ? '제작 브랜드 연결됨' : '미연결'}</span>}</h2><button type="button" className="iw-open" onClick={() => changeView(remote?.connected || loading ? 'owned' : 'connection')}>{remote?.connected || loading ? '열기' : '연결'}<ArrowRight size={14}/></button></div>
          <dl className="iw-stats">{[['초안', 'preparing'], ['검수 대기', 'review'], ['예약', 'scheduled'], ['발행', 'published']].map(([label, key]) => <div key={key}><dt>{label}</dt><dd>{ownedCounts ? ownedCounts[key] ?? 0 : '—'}</dd></div>)}</dl>
          {!loading && !remote?.connected && <p className="iw-stats-note">제작 브랜드를 연결하면 작업 수가 표시됩니다.</p>}{ownedCounts?.attention > 0 && <p className="iw-stats-note iw-stats-alert">확인 필요 {ownedCounts.attention}건</p>}</section>}
      </div></div>
      {planPanel}
      <div className="iw-source-grid"><Source role="A" reference={picks.A} onBrowse={() => campaign ? onPlan(campaign) : onReferences()}/><Source role="B" reference={picks.B} onBrowse={() => campaign ? onPlan(campaign) : onReferences()}/></div>
      {performance}
      <nav className="iw-more-links" aria-label="그 밖의 화면">{canReport && <button type="button" onClick={onReport}>성과 리포트</button>}{onDashboard && <button type="button" onClick={onDashboard}>운영 현황 상세</button>}{canWrite && <button type="button" onClick={() => changeView('brand')}>브랜드 정보</button>}<button type="button" onClick={() => changeView('connection')}>제작 브랜드 연결</button></nav>
    </>}

    {view === 'plan' && <>
      <div className="iw-section-heading"><div><h2>레퍼런스에서 실행 가능한 기획으로</h2><p>캠페인 전략과 촬영 패키지를 구분하고, 두 실행 영역에 같은 저장 버전을 전달합니다.</p></div><div className="iw-actions">{remote?.connected && button('채널 전략', () => { changeView('owned'); setBoardView('strategy') })}{canWrite && button(strategyBusy ? '전략 생성 중…' : '캠페인 전략 생성', () => onStrategy(campaign), true, !campaign || Boolean(strategyBusy))}</div></div>
      <div className="iw-source-grid"><Source role="A" reference={picks.A} onBrowse={() => campaign ? onPlan(campaign) : onReferences()}/><Source role="B" reference={picks.B} onBrowse={() => campaign ? onPlan(campaign) : onReferences()}/></div>
      {campaign?.workflowStatus === 'references_changed' && <p className="iw-alert" role="status">레퍼런스가 바뀌었습니다. 다음 제작에 전달하기 전에 촬영 기획을 다시 생성해주세요. 기존 이력은 보존됩니다.</p>}
      {planPanel}
      {chosen && <section className="iw-conditions"><h2>이번 기획에서 유지할 내용</h2><dl>{[['확정 훅',chosen.input?.brand?.confirmedHook],['필수 장면',chosen.input?.brand?.mustKeep],['CTA',chosen.input?.brand?.cta]].map(([name,value]) => <div key={name}><dt>{name}</dt><dd>{value || '미지정'}</dd></div>)}</dl><div className="iw-actions">{button('인플루언서 가이드로 연결', () => changeView('collaboration'))}{canWrite && button('자체 제작 초안으로 전달', send, true, !remote?.connected)}</div></section>}
      {campaign && <section className="iw-strategy"><div className="iw-section-heading"><h2>캠페인 전략</h2>{button('전략 확인·다운로드', () => onOpenCampaign(campaign, 'strategy'))}</div>{campaign.influencerStrategy ? <details><summary>저장된 전략 내용</summary><p className={strategyPlanStatus(campaign).state === 'stale' ? 'iw-alert' : 'iw-context'}>{strategyPlanStatus(campaign).label}</p><pre>{campaign.influencerStrategy}</pre></details> : <p>아직 저장된 전략이 없습니다. 브랜드 정보와 선택한 자료를 확인한 뒤 생성하세요.</p>}</section>}
    </>}

    {view === 'collaboration' && <>
      {collaborationTabs}
      <CollaborationTable campaign={campaign} collaborators={collaborators} outreach={outreach} recruited={recruited} trackedPosts={trackedPosts} canWrite={canWrite} onPrepare={campaign ? onPrepareOutreach : undefined} onDiscovery={onDiscovery} onGroups={onGroups} contactCell={c => <ContactCell creator={c} canWrite={canWrite} onSave={onSaveContact}/>}/>
      {campaign && <div className="iw-actions">{button('개인별 가이드 생성·관리', () => onOpenCampaign(campaign, 'strategy'), true, !canWrite)}{button('견적·배송·정산', () => onOpenCampaign(campaign, 'overview'))}{onMessages && button('컨택·회신', onMessages)}</div>}
    </>}

    {view === 'owned' && !canReadContent && <div className="iw-empty" role="status"><p>자체 제작은 운영팀 계정에서만 볼 수 있습니다.</p></div>}
    {view === 'owned' && canReadContent && <>
      <h2 className="iw-sr-only">자체 제작 화면</h2>
      <SectionTabs label="자체 제작 화면" active={ownedGroup} onSelect={pickBoard} tabs={[
        { id: 'board', label: '제작 보드', icon: <LayoutGrid size={15} aria-hidden="true"/>, count: loading ? null : rowCount },
        { id: 'review', label: '검수', icon: <ShieldCheck size={15} aria-hidden="true"/>, count: waiting('review'), disabled: !remote?.connected },
        { id: 'posts', label: '예약·발행·성과', icon: <CalendarClock size={15} aria-hidden="true"/>, count: waiting('posts') },
        { id: 'inbox', label: '댓글·DM', icon: <MessagesSquare size={15} aria-hidden="true"/>, count: waiting('comment') == null && waiting('dm') == null ? null : (waiting('comment') || 0) + (waiting('dm') || 0), disabled: !remote?.connected },
        { id: 'accounts', label: '채널 계정', icon: <Link2 size={15} aria-hidden="true"/>, disabled: !remote?.connected },
        { id: 'tools', label: '제작 도구', icon: <Wrench size={15} aria-hidden="true"/>, disabled: !remote?.connected },
      ]}/>
      {OWNED_SUB[ownedGroup] && (ownedGroup !== 'posts' || remote?.connected) && <div className="wc-subtabs" role="group" aria-label={{ inbox: '댓글·DM 화면', posts: '예약·발행·성과 화면' }[ownedGroup] || '제작 도구 화면'}>{OWNED_SUB[ownedGroup].map(([id, label]) => <button type="button" key={id} aria-pressed={boardView === id} onClick={() => pickBoard(id)}>{label}{['comment', 'dm'].includes(id) && waiting(id) != null && <span>{waiting(id)}</span>}</button>)}</div>}
      {remote?.connected && ['comment','dm'].includes(boardView) && <OwnedInbox key={boardView} brandId={brand.id} channel={boardView} canWrite={canWrite} request={request} onRules={() => { setBoardView('flows'); setNotice(''); setError('') }}/>}
      {remote?.connected && boardView === 'review' && <OwnedReview brandId={brand.id} canWrite={canWrite} request={request}/>}
      {remote?.connected && boardView === 'posts' && <OwnedPosts brandId={brand.id} canWrite={canWrite} request={request}/>}
      {remote?.connected && boardView === 'bulk' && <OwnedBulkUpload key={brand.id} brandId={brand.id} canWrite={canWrite} request={request} onAccounts={() => pickBoard('accounts')} onPosts={() => setBoardView('posts')}/>}
      {remote?.connected && boardView === 'performance' && <OwnedPerformance key={brand.id} brandId={brand.id} canWrite={canWrite} request={request}/>}
      {remote?.connected && boardView === 'formats' && <OwnedFormats key={brand.id} brandId={brand.id} canWrite={canWrite} request={request}/>}
      {remote?.connected && boardView === 'flows' && <OwnedAutomations brandId={brand.id} canWrite={canWrite} request={request}/>}
      {remote?.connected && boardView === 'batch' && <OwnedBatches brandId={brand.id} canWrite={canWrite} request={request}/>}
      {remote?.connected && boardView === 'avatar' && <OwnedAvatars brandId={brand.id} canWrite={canWrite} request={request}/>}
      {remote?.connected && boardView === 'lab' && <OwnedReferences brandId={brand.id} canWrite={canWrite} request={request} onPlanPick={campaign ? (ref, role) => onReference({ id: 'lab-' + ref.id, title: ref.title, url: ref.url, platform: ref.platform, creator: ref.creator, views: ref.viewCount ?? null, contentType: 'shortform', source: '레퍼런스 랩 · 내 레퍼런스' }, role) : null}/>}
      {remote?.connected && boardView === 'strategy' && <OwnedStrategy brandId={brand.id} canWrite={canWrite} request={request}/>}
      {remote?.connected && boardView === 'autoscan' && <><OwnedAutoScan brandId={brand.id} canWrite={canWrite} request={request}/><OwnedMetricool brandId={brand.id} canWrite={canWrite} request={request}/></>}
      {remote?.connected && boardView === 'seo' && <OwnedSeo brandId={brand.id} request={request}/>}
      {remote?.connected && boardView === 'accounts' && <OwnedAccounts brandId={brand.id} canWrite={canWrite} request={request}/>}
      {(boardView === 'board' || (boardView === 'posts' && !remote?.connected)) && <>
      {draftTarget && remote?.connected && <OwnedDraftPanel key={draftTarget.mode + ':' + draftTarget.row.key} target={draftTarget} brandId={brand.id} request={request} canWrite={canWrite} canGenerate={canWrite && Boolean(remote.generateEnabled)} blockedReason={!canWrite ? '제작 권한이 없는 계정입니다.' : '이 제작 브랜드 연결은 초안 생성을 허용하지 않았습니다. 「제작 브랜드 연결」에서 "초안 만들기"를 허용해 다시 연결하면 여기서 만들 수 있습니다.'} onClose={() => setDraftTarget(null)} onCreated={refreshData}/>}
      <div className="iw-section-heading"><div><h2>{campaign ? campaign.name : '연결 브랜드 전체'} · 제작 현황</h2><p>현재 불러온 기획·제작물·발행 기록입니다. 같은 콘텐츠의 단계별 기록은 각각 표시됩니다.</p></div><div className="iw-actions">{button('새 기획', () => changeView('plan'))}{remote?.connected && button('대량 제작', () => setBoardView('batch'))}{button(loading ? '확인 중…' : '새로고침', refreshData, false, loading)}{canWrite && campaign && chosen && button('선택 기획 전달', send, true, !remote?.connected)}</div></div>
      <div className="iw-board-toolbar"><span>{loading ? '데이터 확인 중' : `조회 범위 · ${rowCount}건`}</span></div>
      {!loading && !error && !remote?.connected && <div className="iw-setup"><Link2 size={21}/><div><h3>제작 브랜드를 연결해주세요</h3><p>연결 후 실제 작업을 표시합니다. 아래 보드에는 예시 작업을 채우지 않습니다.</p></div>{button('브랜드 연결', () => changeView('connection'), true)}</div>}
      <div className="iw-board" aria-label="제작 진행 보드">{stages.filter(s => boardView !== 'posts' || ['scheduled','published','attention'].includes(s.id)).map(group => <section className={`iw-board-column iw-stage-${group.id}`} key={group.id}><h3>{group.title}<span>{loading ? '—' : group.rows.length}</span></h3>{group.rows.map(row => <ProductionCard key={row.key} row={row} versionLabel={productionVersionLabel(row,campaign,chosen?.id)} onGenerate={row => setDraftTarget({mode:'generate',row})} onView={row => setDraftTarget({mode:'view',row})} onManage={() => setBoardView('posts')}/>)}{!group.rows.length && <p className="iw-column-empty">{loading ? '확인 중…' : error ? '데이터를 확인하지 못했습니다' : !remote?.connected ? '연결 후 표시' : group.id === 'published' ? '아직 발행된 콘텐츠가 없습니다' : group.id === 'attention' ? '확인이 필요한 항목이 없습니다' : '이 단계의 기록 없음'}</p>}</section>)}</div>
      {remote?.nextDraftCursor && <div className="iw-actions">{button(loading ? '추가 제작물 확인 중…' : '이전 제작물 계속 불러오기', () => { setLoading(true); setContinuation({scope:campaignScope,kind:'drafts',cursor:remote.nextDraftCursor,baseline:remote}) }, false, loading)}<span>이전 기록을 더 확인할 수 있습니다.</span></div>}
      {remote?.nextPostCursor && <div className="iw-actions">{button(loading ? '추가 발행 기록 확인 중…' : '이전 발행 기록 계속 불러오기', () => { setLoading(true); setContinuation({scope:campaignScope,kind:'posts',cursor:remote.nextPostCursor,baseline:remote}) }, false, loading)}</div>}
      {remote?.connected && <div className="iw-pagination">{button('이전', () => changePage(page-1), false, loading || page <= 1)}<span>{campaign ? '캠페인' : '브랜드'} 기록 {page}페이지 · 기획 최대 20개와 연결 제작물</span>{button('다음', () => changePage(page+1), false, loading || !hasMoreProductionPages(remote))}</div>}
      {performance}
          </>}
    </>}

    {view === 'references' && <><div className="iw-section-heading"><div><h2>캠페인과 연결된 원본 자료</h2><p>저장 자료를 확인하고 영상 형식과 내용을 선택합니다.</p></div><div className="iw-actions">{remote?.connected && button('레퍼런스 랩', () => { changeView('owned'); setBoardView('lab') })}{button('검색·라이브러리 열기', onReferences, true)}</div></div><div className="iw-reference-grid">{references.map((r,i) => <article key={r.from+':'+r.id+':'+i}><BookOpen size={19}/><span className="iw-context">{r.from} · {r.platform || r.contentType || '원본 자료'}</span><h3>{r.title || '저장 레퍼런스'}</h3><a href={r.url} target="_blank" rel="noreferrer">원본 열기<ExternalLink size={13}/></a>{canWrite && campaign && !['article','image','carousel'].includes(r.contentType) && <div className="iw-actions">{button('A 형식', () => onReference(r,'A'))}{button('B 내용', () => onReference(r,'B'))}</div>}</article>)}</div>{documentCollector}</>}

    {view === 'brand' && <form className="iw-brand-form" onSubmit={e => { e.preventDefault(); onSaveBrand(brief); setNotice('브랜드 정보를 저장했습니다.'); }}><p>브랜드 공통 정보입니다. 기존 학습자료는 유지됩니다.</p>{[['product','제품·서비스'],['persona','핵심 타깃'],['keywords','핵심 키워드'],['differentiator','확인된 차별점·근거'],['exclusions','금지·제외 표현'],['cta','기본 CTA']].map(([key,label]) => <label key={key}>{label}<textarea aria-label={label} value={brief[key] || ''} onChange={e => setBrief({ ...brief, [key]: e.target.value })} maxLength={5000} rows={3}/></label>)}<button className="iw-button iw-primary" disabled={!canWrite}>브랜드 정보 저장</button></form>}
    {view === 'connection' && <OwnedConnection key={brand.id} brand={brand} remote={remote} canWrite={canWrite} request={request} onConnected={message => { setNotice(message); refreshData() }}/>}
    {campaign && view === 'brand' && onExecutionMode && <label className="iw-mode-setting">캠페인 실행 방식<select value={campaign.executionMode || 'influencer'} disabled={!canWrite} onChange={e => onExecutionMode(e.target.value)}><option value="influencer">인플루언서 협업</option><option value="owned">자체 제작</option><option value="hybrid">협업 + 자체 제작</option></select></label>}
  </section>
}
