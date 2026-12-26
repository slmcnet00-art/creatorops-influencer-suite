import ContentPerformanceReport from './ContentPerformanceReport.jsx'
import CampaignArchiveSummary from './CampaignArchiveSummary.jsx'
import { metricValue } from '../shared/contentMetricHistory.js'
import { metricObservationSummary } from '../shared/metricDefinitions.js'

const number = value => Number(value).toLocaleString('ko-KR', { maximumFractionDigits: 1 })
const money = value => `${number(value)}원`

const LABEL = { views: '조회수', likes: '좋아요', comments: '댓글' }
// A measured total with how many items it covers; an unmeasured one stays small and says so.
const figure = data => data && data.value !== null && data.value !== undefined
  ? <dd><strong>{number(data.value)}</strong><small>{data.known}/{data.total ?? data.known}건 확인</small></dd>
  : <dd className="is-missing"><strong>미확인</strong><small>수집된 값 없음</small></dd>

const PLATFORM = { instagram: 'Instagram', facebook: 'Facebook', threads: 'Threads', youtube: 'YouTube', tiktok: 'TikTok', x: 'X', twitter: 'X', wordpress: '블로그' }
const linkHost = value => { try { return new URL(value).hostname.replace(/^www\./, '') } catch { return '링크' } }
export default function ClientReportOverview({ brand, campaign, performance, kpi, posts = [], totals, owned, actions = {}, costMissing = 0, hasCost, hasRevenue, hasEfficiency = true, showContent = true }) {
  const total = performance.total
  const waiting = total ? Math.max(0, total.recruited - total.uploaded) : 0
  const unmeasured = posts.filter(post => metricValue(post, 'views') === null).length
  const gaps = [
    (!hasCost || costMissing > 0) && { title: costMissing > 0 ? `집행 비용 ${costMissing}명 미입력` : '집행 비용 미입력', detail: '입력해야 조회당 비용(CPV·CPM)이 계산됩니다', action: '정산 입력', run: actions.cost },
    !hasRevenue && { title: '매출 원천 미연결', detail: '주문 데이터가 없어 매출은 표시하지 않습니다', action: '유입·구매 보기', run: actions.revenue },
    waiting > 0 && { title: `업로드 미등록 ${waiting}명`, detail: '확정됐지만 콘텐츠 주소가 없습니다', action: '업로드 추적', run: actions.uploads },
    unmeasured > 0 && { title: `조회수 미확인 ${unmeasured}건`, detail: '성과 갱신 또는 관측값 등록이 필요합니다', action: '콘텐츠별 보기', run: actions.content },
  ].filter(Boolean)
  const observation = metricObservationSummary(posts)
  const ranked = posts.filter(post => metricValue(post, 'views') !== null).slice().sort((a, b) => Number(b.views) - Number(a.views)).slice(0, 5)
  const highest = Math.max(1, ...ranked.map(post => Number(post.views)))
  const stages = total ? [
    ['발굴 후보', total.discovered, '명'], ['연락 기록', total.contacted, '건'],
    ['회신 기록', total.responded, '건'], ['섭외 완료', total.recruited, '명'], ['업로드 콘텐츠', total.uploaded, '건'],
  ] : []
  const stageMax = Math.max(1, ...stages.map(stage => stage[1]))
  return <section className="client-report" aria-label="광고주 캠페인 성과 요약">
    <header className="client-report-heading">
      <div><span className="client-report-brand">{brand.name} · 캠페인 성과 보고서</span>
        <h3>{campaign?.name || '캠페인을 선택하세요'}</h3>
        <p>모집 {campaign?.schedule?.recruitStart || '시작일 미입력'} — {campaign?.schedule?.recruitEnd || '마감일 미입력'} · 업로드 마감 {campaign?.schedule?.uploadDue || '미입력'}</p>
      </div>
      <span className="client-report-basis">{posts.length ? `${posts.length}건 콘텐츠 추적 중` : '콘텐츠 연결 대기'}</span>
    </header>

    <CampaignArchiveSummary archive={campaign?.archiveReport} />


    <div className="client-report-lanes">
      <section className="client-report-lane" aria-label="인플루언서 협업 성과">
        <header><h4>인플루언서 협업</h4><span>업로드 {posts.length}건</span></header>
        <dl>{['views', 'likes', 'comments'].map(key => <div key={key}><dt>{LABEL[key]}</dt>{figure(totals?.[key])}</div>)}
          <div><dt>집행 비용</dt>{hasCost && total ? <dd><strong>{money(total.cost)}</strong><small>{hasEfficiency ? '기록된 실제 지출' : '확인된 금액만 합산'}</small></dd> : <dd className="is-missing"><strong>미입력</strong><small>정산을 입력하면 표시</small></dd>}</div></dl>
        <footer>원천: 추적 등록한 업로드 콘텐츠의 공개 지표</footer>
      </section>
      {owned && <section className="client-report-lane" aria-label="자체 제작 성과">
        <header><h4>자체 제작</h4><span>{owned.status === 'ready' && owned.connected ? `발행 ${owned.published}건 · 예약 ${owned.scheduled}건${owned.partial ? ' 이상 (일부만 집계)' : ''}` : owned.status === 'loading' ? '확인 중' : owned.status === 'error' ? '확인하지 못함' : owned.status === 'off' ? '캠페인 선택 필요' : '제작 브랜드 미연결'}</span></header>
        <dl>{['views', 'likes', 'comments'].map(key => <div key={key}><dt>{LABEL[key]}</dt>{owned.published ? figure(owned.metrics?.[key]) : <dd className="is-missing"><strong>발행 후 표시</strong></dd>}</div>)}
          <div><dt>다음 발행</dt>{owned.next ? <dd><strong>{new Date(owned.next).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</strong></dd> : <dd className="is-missing"><strong>예약 없음</strong></dd>}</div></dl>
        {owned.links?.length > 0 && <ul className="client-report-uploads" aria-label="자체 제작 업로드 링크">{owned.links.map(link => <li key={link.url}>
          <a href={link.url} target="_blank" rel="noopener noreferrer">{PLATFORM[link.platform] || link.platform || '게시물'} · {linkHost(link.url)}</a>
          <span>{link.views == null ? '조회수 미확인' : `조회 ${link.views.toLocaleString('ko-KR')}`}</span></li>)}</ul>}
        <footer>원천: 연결된 제작 브랜드의 발행 기록 · 협업 수치와 합산하지 않습니다{owned.status === 'ready' && !owned.connected && owned.onConnect ? <> · <button type="button" className="client-report-link" onClick={owned.onConnect}>제작 브랜드 연결</button></> : null}</footer>
      </section>}
    </div>

    <div className="client-report-money">
      <div><span>기록된 매출</span>{hasRevenue && total ? <strong>{money(total.revenue)}</strong> : <em>미연결</em>}<small>구매·환불 또는 운영 입력 기준</small></div>
      <div><span>매출 대비 집행 효율</span>{hasEfficiency && hasCost && hasRevenue && total?.cost > 0 ? <strong>{number(total.roas)}%</strong> : <em>계산 전</em>}<small>매출 ÷ 비용 × 100 · 귀속 검수 필요</small></div>
    </div>

    <div className="client-report-grid">
      <section className="client-report-block">
        <h4>목표 대비 성과</h4>
        <p>설정한 목표와 실제 기록을 함께 비교합니다.</p>
        {kpi?.metrics.length ? kpi.metrics.map(metric => <div className="client-goal" key={metric.key}>
          <div><strong>{metric.label}</strong><span>{metric.displayActual} <small>/ {metric.displayTarget}</small></span></div>
          <progress max="100" value={Math.min(100, Math.max(0, metric.actual / metric.target * 100))} aria-label={`${metric.label} 목표 달성률`} />
          <small>{number(metric.actual / metric.target * 100)}% 달성 · 등록된 실제값 기준</small>
        </div>) : <p className="client-report-empty">캠페인에 목표를 입력하면 달성률을 비교할 수 있습니다.</p>}
      </section>
      <section className="client-report-block" aria-label="비어 있는 값">
        <h4>비어 있는 값 <span className="client-report-count">{gaps.length}</span></h4>
        <p>채워야 수치가 계산되는 항목입니다.</p>
        {gaps.length ? <ul className="client-report-gaps">{gaps.map(gap => <li key={gap.title}><div><strong>{gap.title}</strong><small>{gap.detail}</small></div>{gap.run && <button type="button" className="secondary-button compact-button" onClick={gap.run}>{gap.action}</button>}</li>)}</ul> : <p className="client-report-empty">비어 있는 값이 없습니다.</p>}
      </section>
    </div>

    <div className="client-report-wide">
      <section className="client-report-block">
        <h4>섭외부터 업로드까지</h4>
        <p>단계별 인원·기록 건수입니다. 단계 간 전환율은 별도 검증합니다.</p>
        {stages.map(([label, value, unit]) => <div className="client-stage" key={label}>
          <span>{label}</span><div className="client-stage-track"><span style={{ width: `${value / stageMax * 100}%` }} /></div>
          <strong>{number(value)}{unit}</strong>
        </div>)}
        {!stages.length && <p className="client-report-empty">캠페인을 선택하면 진행 현황을 표시합니다.</p>}
      </section>
    </div>

    <section className="client-report-block client-content-ranking">
      <div className="client-report-section-title"><h4>조회 상위 콘텐츠</h4><span>선택 캠페인 · 최대 5건</span></div>
      {ranked.length ? <ol>{ranked.map((post, index) => <li key={post.id || post.url || index}>
        <span className="client-content-rank">{String(index + 1).padStart(2, '0')}</span>
        <div className="client-content-name">{post.url ? <a href={post.url} target="_blank" rel="noreferrer">{post.title || '콘텐츠 원본 열기'}</a> : <strong>{post.title || '제목 미입력'}</strong>}<small>{post.platform || '플랫폼 확인 필요'}</small></div>
        <div className="client-stage-track"><span style={{ width: `${Number(post.views) / highest * 100}%` }} /></div>
        <strong>{number(post.views)}회</strong>
      </li>)}</ol> : <p className="client-report-empty">조회수가 확인된 콘텐츠가 생기면 순위를 비교할 수 있습니다.</p>}
    </section>

    {showContent && <ContentPerformanceReport posts={posts} />}

    <footer className="client-report-review">
      <div><strong>다음 검토</strong><p>{!posts.length ? '업로드 URL을 연결하고 콘텐츠 지표를 수집하세요.' : !hasCost || !hasRevenue ? '집행 비용과 구매·환불 데이터를 연결해 비용 대비 성과를 확인하세요.' : '조회 상위 소재의 반응과 전환을 함께 검토해 다음 캠페인의 재사용 후보를 선정하세요.'}</p></div>
      <small>수집일 확인 {observation.dated}/{posts.length}건 · {observation.oldest ? `가장 오래된 수집 ${new Date(observation.oldest).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}` : '수집 시각 확인 필요'}</small>
    </footer>
  </section>
}
