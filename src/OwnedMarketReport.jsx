import { useEffect, useState } from 'react'
import { getAuthenticatedApiHeaders } from './backendSync.js'

const api = import.meta.env.VITE_CREATOROPS_API_BASE_URL || ''
// A summed 0 can mean "none" or "not collected": the stored report does not tell them apart, so it is not shown as a number.
const total = value => (value ? Number(value).toLocaleString('ko-KR') : '집계 없음')
const rate = value => (value == null ? '미확인' : `${Number(value).toLocaleString('ko-KR', { maximumFractionDigits: 2 })}%`)
const amount = (value, currency) => `${Number(value).toLocaleString('ko-KR', { maximumFractionDigits: 2 })} ${currency}`
const when = value => { const time = value ? new Date(/Z|[+-]\d\d:\d\d$/.test(value) ? value : value + 'Z') : null; return time && !Number.isNaN(time.getTime()) ? time.toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }) : '미확인' }
const MONEY = [['revenue', '매출'], ['spend', '광고비'], ['conversion_value', '전환 가치']]

function Markets({ title, rows }) {
  return <div className="campaign-report-table" role="region" aria-label={title} tabIndex={0}><table><caption>{title}</caption>
    <thead><tr><th scope="col">시장</th><th scope="col">발행</th><th scope="col">조회</th><th scope="col">도달</th><th scope="col">좋아요</th><th scope="col">댓글</th><th scope="col">공유</th><th scope="col">저장</th><th scope="col">참여율</th></tr></thead>
    <tbody>{rows.map(row => <tr key={row.key}><th scope="row">{row.label || row.key}</th><td>{row.published}건</td>{['views', 'reach', 'likes', 'comments', 'shares', 'saved'].map(key => <td key={key}>{total(row.totals[key])}</td>)}<td>{rate(row.engagementRate)}</td></tr>)}</tbody></table></div>
}

// Brand-wide totals by country and region, read from ContentFlow's stored report. Not limited to one campaign.
export default function OwnedMarketReport({ brandId }) {
  const [state, setState] = useState({ status: 'loading' })
  useEffect(() => { const controller = new AbortController()
    ;(async () => { try { const response = await fetch(`${api}/unified/report/markets?brandId=${encodeURIComponent(brandId)}`, { headers: await getAuthenticatedApiHeaders(), signal: controller.signal })
      const body = await response.json().catch(() => ({})); if (!response.ok) throw new Error(body.message || '시장별 성과를 불러오지 못했습니다.'); setState({ status: 'ready', data: body.data })
    } catch (e) { if (e.name !== 'AbortError') setState({ status: 'error', message: e.message }) } })()
    return () => controller.abort() }, [brandId])
  if (state.status === 'loading') return <p className="client-report-note" role="status">시장별 성과를 불러오는 중…</p>
  if (state.status === 'error') return <p className="client-report-empty" role="alert">{state.message}</p>
  const data = state.data
  if (!data.available) return <p className="client-report-note">시장별 성과: 아직 집계된 기록이 없습니다. "지표 새로고침"을 실행하면 만들어집니다.</p>
  const money = data.all.money
  return <div className="owned-market-report"><h5>시장별 성과 · 브랜드 전체</h5>
    <p className="client-report-note">이 캠페인만이 아니라 브랜드의 발행 콘텐츠 전체를 국가·권역별로 합한 값입니다. 집계 시각 {when(data.capturedAt)}. 각 플랫폼에서 수집된 값만 더했고, 수집되지 않은 지표는 "집계 없음"으로 표시합니다.</p>
    {data.countries.length > 0 ? <Markets title="국가별 성과" rows={data.countries}/> : <p className="client-report-note">국가가 지정된 발행 콘텐츠가 없습니다.</p>}
    {data.regions.length > 1 && <Markets title="권역별 성과" rows={data.regions}/>}
    {money ? <><dl className="campaign-report-facts">{MONEY.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{money.byCurrency.filter(row => row[key]).map(row => amount(row[key], row.currency)).join(' + ') || '집계 없음'}{money.byCurrency.some(row => row[key] && row.currency !== 'KRW') && money.krw[key] ? ` (약 ${amount(money.krw[key], 'KRW')})` : ''}</dd></div>)}</dl>
      <p className="client-report-note">매출·광고비는 채널이 보고한 값입니다. 원화 환산은 {data.rateDate || '날짜 미확인'} 환율 기준입니다.{money.missingRates.length > 0 ? ` ${money.missingRates.join(', ')} 는 환율이 없어 원화 환산에서 빠졌습니다.` : ''}</p></>
      : <p className="client-report-note">매출·광고비: 채널에서 보고된 값이 없습니다.</p>}
  </div>
}
