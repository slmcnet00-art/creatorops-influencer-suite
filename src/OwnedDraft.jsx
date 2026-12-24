import { useEffect, useState } from 'react'
import { ExternalLink, X } from 'lucide-react'
import { contentflowLink } from '../shared/integratedWorkspace.js'

const PLATFORMS = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', threads: 'Threads' }
const TONES = ['친근한', '전문적인', '유머러스한', '감성적인', '직설적인']

function Script({ script, index, total }) {
  return <article className="od-script">
    {total > 1 && <h4>대본 {index + 1}</h4>}
    {script.thumbnailCopy && <p><small>썸네일 문구</small>{script.thumbnailCopy}</p>}
    {script.concept && <p><small>콘셉트</small>{script.concept}</p>}
    {script.storyboard.length > 0 && <div className="iw-table-wrap"><table><thead><tr><th>시간</th><th>장면</th><th>자막·멘트</th><th>연출</th></tr></thead><tbody>{script.storyboard.map((row, i) => <tr key={i}><td>{row.time}</td><td>{row.scene}</td><td>{row.text}</td><td>{row.action}</td></tr>)}</tbody></table></div>}
    {script.voiceoverScript && <p><small>내레이션 원고</small>{script.voiceoverScript}</p>}
    {script.uploadText && <p><small>업로드 문구</small>{script.uploadText}</p>}
  </article>
}

// One panel for both ends of the step: start a script from a handed-off plan, or read one.
export function OwnedDraftPanel({ target, brandId, canGenerate, blockedReason, request, onClose, onCreated }) {
  const planPlatforms = (target.row.execution?.platforms || []).filter(item => PLATFORMS[item])
  const choices = planPlatforms.length ? planPlatforms : Object.keys(PLATFORMS)
  const [platform, setPlatform] = useState(choices[0]), [tone, setTone] = useState(TONES[0])
  const [state, setState] = useState({ draft: null, busy: false, error: '' })
  const viewId = target.mode === 'view' ? target.row.itemId : null
  useEffect(() => {
    if (viewId == null) return undefined
    const controller = new AbortController()
    request(`drafts?brandId=${encodeURIComponent(brandId)}&itemId=${viewId}`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setState({ draft: result.draft, busy: false, error: '' }) })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setState({ draft: null, busy: false, error: e.message }) })
    return () => controller.abort()
  }, [brandId, viewId, request])
  const generate = async event => {
    event.preventDefault(); if (state.busy) return
    setState({ draft: null, busy: true, error: '' })
    try { const result = await request('drafts/shortform', { brandId, planItemId: Number(target.row.itemId), platform, tone }); setState({ draft: result.draft, busy: false, error: '' }); onCreated() }
    catch (e) { setState({ draft: null, busy: false, error: e.message }) }
  }
  const { draft } = state, native = draft && contentflowLink(draft.url)
  return <section className="wc-card od" aria-label={target.mode === 'view' ? '숏폼 대본' : '숏폼 대본 만들기'}>
    <div className="wc-card-head"><h2>{draft ? draft.title : target.mode === 'view' ? '숏폼 대본' : `숏폼 대본 만들기 · ${target.row.title || '기획'}`}</h2><span className="oi-spacer"/><button type="button" className="wc-icon-button" aria-label="닫기" onClick={onClose}><X size={15}/></button></div>
    <div className="od-body">
      {target.mode === 'generate' && !draft && (canGenerate ? <form className="op-editor" onSubmit={generate}>
        <p className="iw-context">전달한 기획의 확정 훅·필수 장면·CTA를 지켜 대본 초안 1개를 만듭니다. 조건이 빠진 결과는 저장되지 않습니다. 만들 때마다 ContentFlow 쪽 AI 사용료가 발생하며, 음성·영상 생성은 하지 않습니다.</p>
        <label>제작 플랫폼<select value={platform} onChange={event => setPlatform(event.target.value)}>{choices.map(item => <option key={item} value={item}>{PLATFORMS[item]}</option>)}</select></label>
        <label>톤<select value={tone} onChange={event => setTone(event.target.value)}>{TONES.map(item => <option key={item}>{item}</option>)}</select></label>
        {state.error && <p role="alert" className="iw-alert">{state.error}</p>}
        <div className="iw-actions"><button type="submit" className="iw-button iw-primary" disabled={state.busy}>{state.busy ? '대본 만드는 중… (1~2분)' : '대본 초안 만들기'}</button></div>
      </form> : <p className="iw-context" role="status">{blockedReason}</p>)}
      {target.mode === 'view' && !draft && (state.error ? <p role="alert" className="iw-alert">{state.error}</p> : <p className="iw-context">불러오는 중…</p>)}
      {draft && <>
        {target.mode === 'generate' && <p role="status" className="iw-notice">대본 초안을 만들어 제작 보드에 저장했습니다.</p>}
        {draft.scripts.map((script, index) => <Script key={index} script={script} index={index} total={draft.scripts.length}/>)}
        {native && <p className="iw-context"><a href={native} target="_blank" rel="noreferrer">ContentFlow에서 열기 (음성·영상 제작, 예약으로 이어가기) <ExternalLink size={12}/></a></p>}
      </>}
    </div>
  </section>
}
