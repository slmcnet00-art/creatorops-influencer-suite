import { useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { getAuthenticatedApiHeaders } from './backendSync.js'
import OwnedMarketReport from './OwnedMarketReport.jsx'
import { contentflowClickHandler } from './contentflowOpen.js'
import { ownedReportRows } from '../shared/integratedWorkspace.js'

const api = import.meta.env.VITE_CREATOROPS_API_BASE_URL || ''
const number = (value) => (value === null || value === undefined ? '미확인' : Number(value).toLocaleString('ko-KR'))
const day = (value) => (value ? new Date(value).toLocaleDateString('ko-KR') : '미확인')

// The campaign's own published content, read from the connected production brand. Shown beside
// the influencer tabs and never added to their totals: the two are measured by different sources.
export default function OwnedContentReport({ brand, campaign, canWrite = false, onConnect }) {
  const [state, setState] = useState({ status: 'loading' }), [tick, setTick] = useState(0), [refresh, setRefresh] = useState({ busy: false, message: '', error: '' }), [winner, setWinner] = useState({ busy: null, saved: {}, error: '' })
  const brandId = brand?.id, campaignId = campaign?.id
  useEffect(() => {
    if (brandId == null || campaignId == null) return undefined
    const controller = new AbortController()
    ;(async () => {
      try {
        const query = new URLSearchParams({ brandId: String(brandId), campaignId: String(campaignId) })
        const response = await fetch(`${api}/unified/workspace?${query}`, { headers: await getAuthenticatedApiHeaders(), signal: controller.signal })
        const payload = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(payload.message || '자체 제작 성과를 불러오지 못했습니다.')
        setState({ status: 'ready', remote: payload.data || {} })
      } catch (error) {
        if (error.name !== 'AbortError') setState({ status: 'error', message: error.message })
      }
    })()
    return () => controller.abort()
  }, [brandId, campaignId, tick])
  const saveWinner = async (postId) => {
    if (winner.busy !== null) return
    setWinner(current => ({ ...current, busy: postId, error: '' }))
    try {
      const response = await fetch(`${api}/unified/posts/winner`, { method: 'POST', headers: { ...(await getAuthenticatedApiHeaders()), 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId, postId }) })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.message || '우수 소재로 저장하지 못했습니다.')
      setWinner(current => ({ busy: null, error: '', saved: { ...current.saved, [postId]: payload.data.existing ? '이미 저장됨' : '저장됨' } }))
    } catch (error) { setWinner(current => ({ ...current, busy: null, error: error.message })) }
  }
  const refreshMetrics = async () => {
    if (refresh.busy) return
    setRefresh({ busy: true, message: '', error: '' })
    try {
      const response = await fetch(`${api}/unified/metrics/refresh`, { method: 'POST', headers: { ...(await getAuthenticatedApiHeaders()), 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId }) })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.message || '지표를 새로 읽지 못했습니다.')
      const { updated, checked, hasMore } = payload.data
      setRefresh({ busy: false, error: '', message: checked ? `최근 발행 ${checked}건 중 ${updated}건의 지표를 새로 읽었습니다.${hasMore ? ' 더 오래된 콘텐츠는 이번에 읽지 않았습니다.' : ''}` : '지표를 읽을 발행 콘텐츠가 없습니다.' })
      setTick(value => value + 1)
    } catch (error) { setRefresh({ busy: false, message: '', error: error.message }) }
  }

  if (campaignId == null) return <p className="client-report-empty">캠페인을 선택하면 자체 제작 성과를 확인할 수 있습니다.</p>
  if (state.status === 'loading') return <p className="client-report-empty">자체 제작 성과를 불러오는 중입니다.</p>
  if (state.status === 'error') return <p className="client-report-empty" role="alert">{state.message}</p>
  if (!state.remote.connected) {
    return <section className="campaign-report-section"><h4>자체 제작 성과</h4>
      <p className="client-report-empty">이 브랜드에 연결된 자체 제작 브랜드가 없습니다. 한 번 연결하면 브랜드 담당 팀원 모두가 함께 봅니다.</p>
      {onConnect && <button type="button" className="secondary-button compact-button" onClick={onConnect}>제작 브랜드 연결</button>}
    </section>
  }
  const report = ownedReportRows(state.remote, campaignId)
  return <section className="campaign-report-section" onClickCapture={contentflowClickHandler(brandId)}><h4>자체 제작 성과 · {state.remote.brandName}</h4>
    <p className="client-report-note">이 캠페인 기획에서 만들어 발행한 자체 콘텐츠입니다. 인플루언서 성과와 수집 원천이 달라 합산하지 않습니다. 최근 조회분 기준이며 수집되지 않은 값은 미확인으로 표시합니다.</p>
    <dl className="campaign-report-facts">
      <div><dt>발행 콘텐츠</dt><dd>{report.rows.length}건</dd></div>
      {report.totals.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{number(item.value)}{item.value !== null && item.known < report.rows.length ? ` · ${item.known}건 확인` : ''}</dd></div>)}
      <div><dt>제작·예약 진행 중</dt><dd>{report.inProgress}건</dd></div>
    </dl>
    {report.rows.length ? <div className="campaign-report-table" role="region" aria-label="자체 제작 발행 콘텐츠" tabIndex={0}><table><caption>자체 제작 발행 콘텐츠</caption>
      <thead><tr><th scope="col">콘텐츠</th><th scope="col">형식</th><th scope="col">조회수</th><th scope="col">좋아요</th><th scope="col">댓글</th><th scope="col">관측일</th>{canWrite && <th scope="col">다음 제작에 활용</th>}</tr></thead>
      <tbody>{report.rows.map((row) => <tr key={row.key}>
        <th scope="row">{row.link ? <a href={row.link} target="_blank" rel="noreferrer">{row.title} <ExternalLink size={12}/></a> : row.title}</th>
        <td>{row.format}</td>{row.metrics.map((metric) => <td key={metric.label}>{number(metric.value)}</td>)}<td>{day(row.observedAt)}</td>
        {canWrite && <td>{row.postId == null ? '' : winner.saved[row.postId] ? <span role="status">{winner.saved[row.postId]}</span> : <button type="button" className="secondary-button compact-button" disabled={winner.busy !== null} onClick={() => saveWinner(row.postId)}>{winner.busy === row.postId ? '저장 중…' : '우수 소재로 저장'}</button>}</td>}
      </tr>)}</tbody></table></div> : <p className="client-report-empty">아직 발행 완료된 자체 콘텐츠가 없습니다.</p>}
    {winner.error && <p className="client-report-empty" role="alert">{winner.error}</p>}
    {canWrite && Object.keys(winner.saved).length > 0 && <p className="client-report-note" role="status">저장한 우수 소재는 자체 제작의 "레퍼런스 랩" 탭에서 가이드로 만들어 다음 초안에 쓸 수 있습니다.</p>}
    {canWrite && <p className="client-report-note"><button type="button" className="secondary-button compact-button" disabled={refresh.busy} onClick={refreshMetrics}>{refresh.busy ? '지표 읽는 중… (최대 2분)' : '지표 새로고침'}</button> 각 플랫폼에서 조회수·좋아요·댓글을 다시 읽어옵니다.</p>}
    {refresh.message && <p className="client-report-note" role="status">{refresh.message}</p>}{refresh.error && <p className="client-report-empty" role="alert">{refresh.error}</p>}
    <OwnedMarketReport key={`${brandId}:${tick}`} brandId={brandId}/>
    <p className="client-report-note">키워드 검색 순위는 자체 제작의 "검색 순위" 탭에서 조회합니다.</p>
  </section>
}
