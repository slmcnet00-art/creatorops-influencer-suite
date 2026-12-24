import { useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'

const when = value => { const time = value ? new Date(/Z|[+-]\d\d:\d\d$/.test(value) ? value : value + 'Z') : null; return time && !Number.isNaN(time.getTime()) ? time.toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }) : '미확인' }

// Naver Blog cannot be published to from here. The team copies the prepared post, publishes it in Naver,
// and records the address so the board and later related-post links know it went out.
export function NaverPublish({ itemId, brandId, canWrite, request, edited }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(''), [url, setUrl] = useState(''), [copied, setCopied] = useState(''), [fixing, setFixing] = useState(false)
  useEffect(() => { let live = true
    request(`drafts/naver?brandId=${encodeURIComponent(brandId)}&itemId=${encodeURIComponent(itemId)}`).then(d => { if (live) setData(d) }).catch(e => { if (live) setError(e.message) })
    return () => { live = false } }, [itemId, brandId, request])
  const run = async (name, path, body) => { if (busy) return; setBusy(name); setError(''); setCopied('')
    try { setData(await request(path, { brandId, itemId, ...body })); setUrl(''); setFixing(false) } catch (e) { setError(e.message) } finally { setBusy('') } }
  const copy = async (name, plain, html) => { setCopied('')
    try { if (html && window.ClipboardItem && navigator.clipboard?.write) await navigator.clipboard.write([new window.ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]); else await navigator.clipboard.writeText(plain)
      setCopied(name + ' 복사했습니다.') } catch { setCopied('복사하지 못했습니다. 아래 내용을 직접 선택해 복사해주세요.') } }
  if (error && !data) return <p role="alert" className="iw-alert">네이버 블로그 발행 정보를 불러오지 못했습니다: {error}</p>
  if (!data) return <p className="iw-context" role="status">네이버 블로그 발행 정보를 불러오는 중…</p>
  const pack = data.package, valid = /^https:\/\/(blog\.naver\.com|m\.blog\.naver\.com|naver\.me)\/\S+$/.test(url.trim())
  const record = <form className="od-naver-record" onSubmit={event => { event.preventDefault(); if (valid) run('published', 'drafts/naver/published', { url: url.trim() }) }}>
    <label>발행한 글 주소<input type="url" value={url} maxLength={500} placeholder="https://blog.naver.com/…" onChange={event => setUrl(event.target.value)}/></label>
    <button type="submit" className="iw-button iw-primary" disabled={Boolean(busy) || !valid}>{busy === 'published' ? '기록 중…' : data.state === 'published' ? '주소 고치기' : '발행 완료로 기록'}</button>
    {fixing && <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => { setFixing(false); setUrl('') }}>그만두기</button>}
  </form>
  return <section className="od-naver" aria-label="네이버 블로그 발행">
    <h4>네이버 블로그 발행 <span className={`wc-chip wc-chip-${data.state === 'published' ? 'ok' : 'type'}`}>{data.state === 'published' ? '발행 완료' : data.state === 'ready' ? '발행 대기' : '준비 전'}</span></h4>
    <p className="iw-context">네이버 블로그는 자동 발행 연결이 없습니다. 준비된 글을 복사해 네이버에서 직접 발행한 뒤, 글 주소를 여기에 기록합니다.</p>
    {error && <p role="alert" className="iw-alert">{error}</p>}
    {data.state === 'published' && <><dl className="os-detail"><dt>발행 주소</dt><dd>{data.publishedUrl ? <a href={data.publishedUrl} target="_blank" rel="noopener noreferrer">{data.publishedUrl} <ExternalLink size={12} aria-hidden="true"/></a> : '미확인'}</dd><dt>기록 시각</dt><dd>{when(data.publishedAt)}</dd></dl>
      {canWrite && (fixing ? record : <div className="iw-actions"><button type="button" className="iw-button" onClick={() => setFixing(true)}>주소 고치기</button></div>)}</>}
    {data.state !== 'published' && <>
      {pack && edited && <p role="status" className="iw-notice">문구를 수정했습니다. 복사용 글은 수정 전 내용이니 다시 준비해주세요.</p>}
      {canWrite && <div className="iw-actions"><button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => run('ready', 'drafts/naver/ready')}>{busy === 'ready' ? '준비 중…' : pack ? '복사용 글 다시 준비' : '복사용 글 준비'}</button>
        {pack && <a className="iw-button" href={data.writeUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} aria-hidden="true"/> 네이버 글쓰기 열기</a>}</div>}
      {!canWrite && !pack && <p className="iw-context" role="status">아직 복사용 글이 준비되지 않았습니다.</p>}
      {pack && <><p className="iw-context">준비 시각 {when(data.preparedAt)}</p>
        <div className="iw-actions"><button type="button" className="iw-button" onClick={() => copy('제목을', pack.title)}>제목 복사</button><button type="button" className="iw-button" onClick={() => copy('본문을 서식과 함께', pack.text, pack.html)}>본문 복사 (서식 포함)</button><button type="button" className="iw-button" onClick={() => copy('본문을 글자만', pack.text)}>본문 복사 (글자만)</button>{pack.tags && <button type="button" className="iw-button" onClick={() => copy('태그를', pack.tags)}>태그 복사</button>}<span role="status">{copied}</span></div>
        <details><summary>복사용 글 보기</summary><dl className="os-detail"><dt>제목</dt><dd>{pack.title}</dd><dt>본문</dt><dd>{pack.text}</dd>{pack.imagePlan.length > 0 && <><dt>넣을 이미지</dt><dd>{pack.imagePlan.map((note, index) => `${index + 1}. ${note}`).join('\n')}</dd></>}</dl></details>
        {canWrite && record}</>}
    </>}
  </section>
}

const MARKETS = ['한국', '미국', '일본', '글로벌']

// Keyword ideas while planning an article. AI suggestions: difficulty and intent are estimates, not measured search data.
export function KeywordIdeas({ brandId, request, topic: initial }) {
  const [open, setOpen] = useState(false), [topic, setTopic] = useState(initial), [market, setMarket] = useState(MARKETS[0]), [state, setState] = useState({ busy: false, data: null, error: '' })
  const find = async () => { if (state.busy || topic.trim().length < 2) return; setState({ busy: true, data: null, error: '' })
    try { setState({ busy: false, data: await request('keywords', { brandId, topic: topic.trim(), market }), error: '' }) } catch (e) { setState({ busy: false, data: null, error: e.message }) } }
  const data = state.data
  if (!open) return <div className="iw-actions ob-wide"><button type="button" className="iw-button" onClick={() => setOpen(true)}>키워드 추천 받기</button></div>
  return <section className="od-keywords ob-wide" aria-label="키워드 추천">
    <div className="od-naver-record"><label>주제<input value={topic} maxLength={200} onChange={event => setTopic(event.target.value)}/></label><label>시장<select value={market} onChange={event => setMarket(event.target.value)}>{MARKETS.map(item => <option key={item}>{item}</option>)}</select></label>
      <button type="button" className="iw-button iw-primary" disabled={state.busy || topic.trim().length < 2} onClick={find}>{state.busy ? '찾는 중… (최대 1~2분)' : '추천 받기'}</button><button type="button" className="iw-button" disabled={state.busy} onClick={() => setOpen(false)}>닫기</button></div>
    <p className="iw-context">AI가 제안하는 후보입니다. 난이도·의도는 추정이며 실제 검색량을 측정한 값이 아닙니다. 요청할 때마다 AI 사용량이 듭니다.</p>
    {state.error && <p role="alert" className="iw-alert">{state.error}</p>}
    {data && <dl className="os-detail">
      <dt>핵심 키워드</dt><dd>{data.primary || '없음'}</dd>
      {data.longtail.length > 0 && <><dt>세부 키워드</dt><dd>{data.longtail.map(row => `${row.keyword}${row.intent || row.difficulty ? ` (${[row.intent, row.difficulty && '난이도 ' + row.difficulty].filter(Boolean).join(' · ')})` : ''}`).join('\n')}</dd></>}
      {data.questions.length > 0 && <><dt>질문형</dt><dd>{data.questions.map(row => row.question).join('\n')}</dd></>}
      {data.conversational.length > 0 && <><dt>AI 검색 질문</dt><dd>{data.conversational.map(row => row.query).join('\n')}</dd></>}
      {data.angles.length > 0 && <><dt>글 제목 아이디어</dt><dd>{data.angles.map(row => `${row.title}${row.reason ? ' — ' + row.reason : ''}`).join('\n')}</dd></>}
      {data.naver.length > 0 && <><dt>네이버 특화</dt><dd>{data.naver.join(', ')}</dd></>}
    </dl>}
  </section>
}
