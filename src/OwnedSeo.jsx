import { useEffect, useState } from 'react'

const number = value => value == null ? '미확인' : Number(value).toLocaleString('ko-KR')
const keywordList = text => [...new Set(text.split(/[\n,]/).map(item => item.trim()).filter(Boolean))]

// Search ranks of the brand's own site (Google Search Console) and blog posts (Naver).
export function OwnedSeo({ brandId, request }) {
  const [sites, setSites] = useState(null), [loadError, setLoadError] = useState('')
  const [google, setGoogle] = useState({ siteUrl: '', days: 28, keywords: '' }), [naver, setNaver] = useState({ blogUrl: '', keywords: '' })
  const [googleResult, setGoogleResult] = useState(null), [naverResult, setNaverResult] = useState(null), [busy, setBusy] = useState(''), [errors, setErrors] = useState({})
  useEffect(() => {
    const controller = new AbortController()
    request(`seo/sites?brandId=${encodeURIComponent(brandId)}`, undefined, controller.signal)
      .then(result => { if (controller.signal.aborted) return; setSites(result); setGoogle(form => ({ ...form, siteUrl: result.sites[0] || '' })) })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setLoadError(e.message) })
    return () => controller.abort()
  }, [brandId, request])
  const run = async (key, operation) => { if (busy) return; setBusy(key); setErrors(current => ({ ...current, [key]: '' })); try { await operation() } catch (e) { setErrors(current => ({ ...current, [key]: e.message })) } finally { setBusy('') } }
  const checkGoogle = event => { event.preventDefault(); const keywords = keywordList(google.keywords); if (keywords.length > 20) return setErrors({ ...errors, google: '키워드는 20개까지 입력해주세요.' }); run('google', async () => setGoogleResult(await request('seo/rank', { brandId, siteUrl: google.siteUrl, days: google.days, keywords }))) }
  const checkNaver = event => { event.preventDefault(); const keywords = keywordList(naver.keywords); if (!keywords.length || keywords.length > 10) return setErrors({ ...errors, naver: '키워드를 1~10개 입력해주세요.' }); run('naver', async () => setNaverResult(await request('seo/naver-rank', { brandId, blogUrl: naver.blogUrl.trim(), keywords }))) }
  return <div className="os">
    <section className="wc-card" aria-label="Google 검색 순위">
      <div className="wc-card-head"><h2>Google 검색 순위</h2></div>
      {loadError ? <p role="alert" className="iw-alert op-pad">{loadError}</p> : !sites ? <p className="iw-context op-pad">불러오는 중…</p> : !sites.googleConnected ? <p className="iw-context op-pad" role="status">이 브랜드에 연결된 Google 계정이 없습니다. 채널 계정에서 Google을 연결하면 Search Console 순위를 볼 수 있습니다.</p> : !sites.sites.length ? <p className="iw-context op-pad" role="status">연결된 Google 계정에 Search Console 사이트가 없습니다. Search Console에 사이트를 등록해주세요.</p> : <form className="op-editor op-pad" onSubmit={checkGoogle}>
        <label>사이트<select value={google.siteUrl} onChange={event => setGoogle({ ...google, siteUrl: event.target.value })}>{sites.sites.map(site => <option key={site}>{site}</option>)}</select></label>
        <label>기간<select value={google.days} onChange={event => setGoogle({ ...google, days: Number(event.target.value) })}>{[7, 28, 90].map(days => <option key={days} value={days}>최근 {days}일</option>)}</select></label>
        <label>키워드 (선택)<textarea rows={2} value={google.keywords} placeholder="비워두면 상위 50개 키워드를 보여줍니다. 쉼표나 줄바꿈으로 구분" onChange={event => setGoogle({ ...google, keywords: event.target.value })}/></label>
        {errors.google && <p role="alert" className="iw-alert">{errors.google}</p>}
        <div className="iw-actions"><button type="submit" className="iw-button iw-primary" disabled={Boolean(busy)}>{busy === 'google' ? '조회 중…' : '순위 조회'}</button></div>
      </form>}
      {googleResult && <div className="op-pad"><p className="iw-context">{googleResult.site} · {googleResult.period} · Search Console 기준 평균 순위</p>
        {googleResult.keywords.length ? <div className="iw-table-wrap"><table><thead><tr><th>키워드</th><th>평균 순위</th><th>클릭</th><th>노출</th><th>클릭률</th></tr></thead><tbody>{googleResult.keywords.map(row => <tr key={row.keyword}><td>{row.keyword}</td><td>{row.position ?? '미확인'}</td><td>{number(row.clicks)}</td><td>{number(row.impressions)}</td><td>{row.ctr == null ? '미확인' : `${row.ctr}%`}</td></tr>)}</tbody></table></div> : <p className="iw-context" role="status">이 기간에 기록된 키워드가 없습니다.</p>}</div>}
    </section>
    <section className="wc-card" aria-label="네이버 블로그 순위">
      <div className="wc-card-head"><h2>네이버 블로그 순위</h2></div>
      <form className="op-editor op-pad" onSubmit={checkNaver}>
        <label>블로그 주소 또는 아이디<input value={naver.blogUrl} maxLength={300} required placeholder="예: https://blog.naver.com/myblog" onChange={event => setNaver({ ...naver, blogUrl: event.target.value })}/></label>
        <label>키워드 (최대 10개)<textarea rows={2} value={naver.keywords} required placeholder="쉼표나 줄바꿈으로 구분" onChange={event => setNaver({ ...naver, keywords: event.target.value })}/></label>
        {errors.naver && <p role="alert" className="iw-alert">{errors.naver}</p>}
        <div className="iw-actions"><button type="submit" className="iw-button iw-primary" disabled={Boolean(busy)}>{busy === 'naver' ? '확인 중…' : '순위 확인'}</button></div>
      </form>
      {naverResult && <div className="op-pad"><p className="iw-context">{naverResult.blogUrl} · {naverResult.checkedAt} 확인 · 네이버 블로그 검색 결과에서 찾은 순위</p>
        <div className="iw-table-wrap"><table><thead><tr><th>키워드</th><th>가장 높은 순위</th><th>찾은 글</th></tr></thead><tbody>{naverResult.keywords.map(row => <tr key={row.keyword}><td>{row.keyword}</td><td>{row.bestRank == null ? `상위 ${number(row.searched)}개 안에 없음` : `${row.bestRank}위`}</td><td>{row.posts.length ? row.posts.map(post => <div key={post.link}>{/^https:\/\//.test(post.link) ? <a href={post.link} target="_blank" rel="noreferrer">{post.title || post.link}</a> : post.title} ({post.rank}위)</div>) : '없음'}</td></tr>)}</tbody></table></div></div>}
    </section>
  </div>
}
