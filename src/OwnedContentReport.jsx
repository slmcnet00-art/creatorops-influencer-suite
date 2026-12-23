import { useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { getAuthenticatedApiHeaders } from './backendSync.js'
import { contentflowClickHandler } from './contentflowOpen.js'
import { contentflowLink, ownedReportRows } from '../shared/integratedWorkspace.js'

const api = import.meta.env.VITE_CREATOROPS_API_BASE_URL || ''
const number = (value) => (value === null || value === undefined ? '미확인' : Number(value).toLocaleString('ko-KR'))
const day = (value) => (value ? new Date(value).toLocaleDateString('ko-KR') : '미확인')

// The campaign's own published content, read from the connected production brand. Shown beside
// the influencer tabs and never added to their totals: the two are measured by different sources.
export default function OwnedContentReport({ brand, campaign, onConnect }) {
  const [state, setState] = useState({ status: 'loading' })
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
  }, [brandId, campaignId])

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
      <thead><tr><th scope="col">콘텐츠</th><th scope="col">형식</th><th scope="col">조회수</th><th scope="col">좋아요</th><th scope="col">댓글</th><th scope="col">관측일</th></tr></thead>
      <tbody>{report.rows.map((row) => <tr key={row.key}>
        <th scope="row">{row.link ? <a href={row.link} target="_blank" rel="noreferrer">{row.title} <ExternalLink size={12}/></a> : row.title}</th>
        <td>{row.format}</td>{row.metrics.map((metric) => <td key={metric.label}>{number(metric.value)}</td>)}<td>{day(row.observedAt)}</td>
      </tr>)}</tbody></table></div> : <p className="client-report-empty">아직 발행 완료된 자체 콘텐츠가 없습니다.</p>}
    {contentflowLink('/analytics/seo') && <p className="client-report-note"><a href={contentflowLink('/analytics/seo')} target="_blank" rel="noreferrer">SEO 키워드 순위 보기 <ExternalLink size={12}/></a> · 키워드 순위는 ContentFlow에서 수집하며 새 창으로 열립니다.</p>}
  </section>
}
