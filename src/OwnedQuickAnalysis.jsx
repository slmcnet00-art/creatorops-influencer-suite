import { useState } from 'react'

const KIND = { shortform: { label: '숏폼 영상', field: '자막·대본', hint: '영상의 자막이나 대본을 붙여 넣습니다.', limit: 3000 }, image: { label: '이미지·카드', field: '이미지 설명', hint: '이미지에 무엇이 어떻게 담겼는지 글로 적습니다. 이미지 파일을 읽지는 않습니다.', limit: 2000 }, article: { label: '글', field: '본문', hint: '글 본문을 붙여 넣습니다.', limit: 3000 } }

// Why did this piece of someone else's content work? An AI reading of pasted text, or of a public page's text
// fetched on request; nothing is saved.
export function QuickAnalysis({ brandId, request }) {
  const [kind, setKind] = useState('shortform'), [title, setTitle] = useState(''), [text, setText] = useState(''), [state, setState] = useState({ busy: false, data: null, error: '' })
  const length = text.trim().length, ready = length >= 20 && length <= 20000
  const run = async event => { event.preventDefault(); if (state.busy || !ready) return; setState({ busy: true, data: null, error: '' })
    try { setState({ busy: false, data: await request('analyze', { brandId, kind, title: title.trim(), text: text.trim() }), error: '' }) } catch (e) { setState({ busy: false, data: null, error: e.message }) } }
  const [url, setUrl] = useState(''), [load, setLoad] = useState({ busy: false, note: '', error: '' })
  const fetchPage = async () => { if (load.busy || !/^https:\/\/\S+$/.test(url.trim())) return; setLoad({ busy: true, note: '', error: '' })
    try { const page = await request('analyze/page', { brandId, url: url.trim() }); setText(page.text); if (page.title && kind !== 'image') setTitle(page.title); setState({ busy: false, data: null, error: '' }); setLoad({ busy: false, note: `본문 ${page.text.length.toLocaleString('ko-KR')}자를 불러왔습니다${page.truncated ? ' (길어서 앞부분만)' : ''}. 메뉴·광고 문구가 섞였으면 지운 뒤 분석하세요.`, error: '' }) } catch (e) { setLoad({ busy: false, note: '', error: e.message }) } }
  const data = state.data
  return <section className="ol or-analyze-wrap" aria-label="빠른 분석">
    <form className="op-editor or-analyze" onSubmit={run}>
      <label>콘텐츠 종류<select value={kind} onChange={event => { setKind(event.target.value); setState({ busy: false, data: null, error: '' }) }}>{Object.entries(KIND).map(([id, row]) => <option key={id} value={id}>{row.label}</option>)}</select></label>
      {kind !== 'image' && <label>제목 <small>선택</small><input value={title} maxLength={300} onChange={event => setTitle(event.target.value)}/></label>}
      {kind === 'article' && <div className="ob-wide or-fetch"><label>글 주소 <small>선택 · 공개된 글의 본문을 불러옵니다</small><input type="url" value={url} maxLength={2000} placeholder="https://" onChange={event => setUrl(event.target.value)}/></label><button type="button" className="iw-button" disabled={load.busy || !/^https:\/\/\S+$/.test(url.trim())} onClick={fetchPage}>{load.busy ? '불러오는 중…' : '본문 불러오기'}</button>
        {load.error && <p role="alert" className="iw-alert">{load.error}</p>}{load.note && <p role="status" className="iw-context">{load.note}</p>}</div>}
      <label className="ob-wide">{KIND[kind].field} <small>{KIND[kind].hint}</small><textarea rows={8} value={text} maxLength={20000} onChange={event => setText(event.target.value)}/>
        <small>{length.toLocaleString('ko-KR')}자{length > KIND[kind].limit ? ` · 앞의 ${KIND[kind].limit.toLocaleString('ko-KR')}자까지만 분석합니다` : length > 0 && length < 20 ? ' · 20자 이상 필요합니다' : ''}</small></label>
      <div className="iw-actions ob-wide"><button type="submit" className="iw-button iw-primary" disabled={state.busy || !ready}>{state.busy ? '분석 중… (최대 1~2분)' : '분석하기'}</button></div>
    </form>
    <div className="or-analyze-result">{state.error && <p role="alert" className="iw-alert">{state.error}</p>}
    {data ? <section className="or-guide" aria-label="분석 결과"><h4>분석 결과 · {KIND[data.kind].label}</h4>
      {data.truncated && <p className="iw-context" role="status">내용이 길어 앞의 {data.readLimit.toLocaleString('ko-KR')}자만 분석했습니다.</p>}
      <dl className="os-detail">{data.rows.map(row => [<dt key={row.label}>{row.label}</dt>, <dd key={row.label + ':v'}>{row.lines.join('\n')}</dd>])}</dl></section> : !state.error && <p className="iw-context or-analyze-empty">{state.busy ? '분석하는 중입니다…' : '분석 결과가 여기에 표시됩니다.'}</p>}</div>
    <p className="iw-context or-analyze-note">AI가 붙여 넣은 내용만 읽고 해석한 결과이며 저장되지 않습니다. 요청할 때마다 AI 사용량이 듭니다. 계속 쓰려면 "내 레퍼런스"에 저장하고 제작 가이드를 만드세요.</p>
  </section>
}
