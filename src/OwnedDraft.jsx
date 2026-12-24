import { useEffect, useState } from 'react'
import { GenerationJobs } from './OwnedGeneration.jsx'
import { DraftEditor } from './OwnedDraftEdit.jsx'
import { ExternalLink, X } from 'lucide-react'
import { KeywordIdeas, NaverPublish } from './OwnedArticleTools.jsx'
import { contentflowLink } from '../shared/integratedWorkspace.js'

const PLATFORMS = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', threads: 'Threads' }
const TONES = ['친근한', '전문적인', '유머러스한', '감성적인', '직설적인']
const ARTICLE_TYPES = ['블로그 포스트', 'SNS 장문 포스트', '뉴스레터', '카드뉴스 스크립트', '보도자료', '상품 설명글']
const WORD_COUNTS = ['300자', '500자', '800자', '1500자', '3000자']
const FORMATS = { problem: '문제해결', before_after: '비포애프터', information: '정보제공', story: '스토리텔링', template: '템플릿', meme: '밈·이벤트', caption: '캡션' }
const VISUAL_MODES = { mixed: '혼합', food: '음식·손·제품 중심', avatar: '아바타', text: '텍스트 중심' }
const DRAFT_KINDS = {
  shortform: { label: '숏폼 대본', result: '대본', next: '음성·영상 제작, 예약으로 이어가기', scope: '음성·영상 생성은 하지 않습니다.' },
  image: { label: '이미지·카드뉴스 기획', result: '이미지 기획', next: '이미지 제작, 예약으로 이어가기', scope: '이미지 파일은 만들지 않고, 무엇을 어떻게 만들지와 캡션만 정리합니다.' },
  article: { label: '글 초안', result: '글', next: '편집, 발행으로 이어가기', scope: '발행은 하지 않습니다.' },
}

const Field = ({ label, children }) => children ? <p><small>{label}</small>{children}</p> : null

function Script({ script, index, total }) {
  return <article className="od-script">
    {total > 1 && <h4>대본 {index + 1}</h4>}
    <Field label="썸네일 문구">{script.thumbnailCopy}</Field>
    <Field label="콘셉트">{script.concept}</Field>
    {script.storyboard.length > 0 && <div className="iw-table-wrap"><table><thead><tr><th>시간</th><th>장면</th><th>자막·멘트</th><th>연출</th></tr></thead><tbody>{script.storyboard.map((row, i) => <tr key={i}><td>{row.time}</td><td>{row.scene}</td><td>{row.text}</td><td>{row.action}</td></tr>)}</tbody></table></div>}
    <Field label="내레이션 원고">{script.voiceoverScript}</Field>
    <Field label="업로드 문구">{script.uploadText}</Field>
    {script.productionPlan && <Package plan={script.productionPlan}/>}
  </article>
}

const List = ({ label, items }) => items.length > 0 ? <div className="od-list"><small>{label}</small><ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul></div> : null

function Package({ plan }) {
  const dm = plan.dmDraft, analysis = plan.referenceAnalysis
  return <div className="od-package">
    <h4>촬영 패키지</h4>
    <Field label="조합 이유">{plan.combinationReason}</Field>
    <List label="레퍼런스에서 바꾼 점" items={plan.adaptations}/>
    <List label="첫 자막 후보" items={plan.hookOptions}/>
    <Field label="후킹 공식">{plan.hookFormula}</Field>
    {plan.cutList.length > 0 && <><small>컷 목록</small><div className="iw-table-wrap"><table><thead><tr><th>시간</th><th>화면</th><th>대본·자막</th><th>편집</th><th>소리</th></tr></thead><tbody>{plan.cutList.map((cut, i) => <tr key={i}><td>{cut.time}</td><td>{cut.visual}</td><td>{cut.voiceover}</td><td>{cut.edit}</td><td>{cut.audio}</td></tr>)}</tbody></table></div></>}
    {plan.shootingChecklist.length > 0 && <><small>촬영 체크리스트</small><div className="iw-table-wrap"><table><thead><tr><th>구분</th><th>준비할 것</th></tr></thead><tbody>{plan.shootingChecklist.map((row, i) => <tr key={i}><td>{row.category}</td><td>{row.task}</td></tr>)}</tbody></table></div></>}
    {plan.objectionProof.length > 0 && <><small>의심 → 입증 장면</small><div className="iw-table-wrap"><table><thead><tr><th>의심</th><th>입증 장면</th><th>근거</th></tr></thead><tbody>{plan.objectionProof.map((row, i) => <tr key={i}><td>{row.question}</td><td>{row.scene}</td><td>{row.evidence}</td></tr>)}</tbody></table></div></>}
    <List label="레퍼런스 확인 범위" items={analysis.observations}/>
    <List label="AI 가설 (검증 전)" items={analysis.hypotheses}/>
    <List label="미확인" items={analysis.unknowns}/>
    {(dm.keyword || dm.information) && <div className="od-list"><small>댓글·DM 초안 (자동 발송되지 않습니다)</small>
      <Field label="댓글 키워드">{dm.keyword}</Field>
      <List label="공개 답글" items={dm.publicReplies}/>
      <Field label="정보 DM">{dm.information}</Field>
      <Field label="비팔로워 안내">{dm.nonFollower}</Field>
      <Field label="팔로우 확인 후">{dm.followCheck}</Field>
      <List label="발송 보류 사유" items={dm.holdReasons}/>
    </div>}
    <List label="검수할 질문" items={plan.reviewQuestions}/>
  </div>
}

function ImageBrief({ image }) {
  return <article className="od-script">
    <Field label="비주얼 콘셉트">{image.concept}</Field>
    <Field label="구도·레이아웃">{image.composition}</Field>
    <Field label="색상">{image.colorPalette}</Field>
    <Field label="핵심 시각 요소">{image.visualElements.join(' · ')}</Field>
    <Field label="이미지에 넣을 문구">{image.textOverlay}</Field>
    <Field label="캡션">{image.caption}</Field>
    <Field label="해시태그">{image.hashtags}</Field>
    <Field label="CTA">{image.cta}</Field>
  </article>
}

function Article({ article }) {
  return <article className="od-script">
    <Field label="제목">{article.title}</Field>
    <Field label="검색 설명">{article.metaDescription}</Field>
    <Field label="도입부">{article.intro}</Field>
    {article.sections.map((section, i) => <Field key={i} label={section.subtitle || `본문 ${i + 1}`}>{section.content}</Field>)}
    <Field label="마무리">{article.conclusion}</Field>
    <Field label="태그">{article.tags}</Field>
  </article>
}

// One panel for both ends of the step: start a draft from a handed-off plan, or read one.
export function OwnedDraftPanel({ target, brandId, canGenerate, canWrite = false, blockedReason, request, onClose, onCreated }) {
  const planPlatforms = (target.row.execution?.platforms || []).filter(item => PLATFORMS[item])
  const choices = planPlatforms.length ? planPlatforms : Object.keys(PLATFORMS)
  const [kind, setKind] = useState('shortform'), [platform, setPlatform] = useState(choices[0]), [tone, setTone] = useState(TONES[0])
  const [articleType, setArticleType] = useState(ARTICLE_TYPES[0]), [wordCount, setWordCount] = useState('800자')
  const [withPackage, setWithPackage] = useState(true), [format, setFormat] = useState('problem'), [visualMode, setVisualMode] = useState('mixed')
  const [state, setState] = useState({ draft: null, busy: false, error: '' }), [editing, setEditing] = useState(false), [edited, setEdited] = useState(false)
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
    const options = kind === 'article' ? { articleType, wordCount } : kind === 'image' ? { platform } : { platform, tone, ...(withPackage ? { package: true, format, visualMode } : {}) }
    try { const result = await request('drafts/' + kind, { brandId, planItemId: Number(target.row.itemId), ...options }); setState({ draft: result.draft, busy: false, error: '' }); onCreated() }
    catch (e) { setState({ draft: null, busy: false, error: e.message }) }
  }
  const { draft } = state, native = draft && contentflowLink(draft.url)
  const shown = DRAFT_KINDS[draft?.kind || (target.mode === 'view' ? target.row.contentType : kind)] || DRAFT_KINDS.shortform
  const references = (target.row.references || []).filter(item => item.title || item.url)
  const roles = new Set(references.map(item => item.role).filter(role => role === 'A' || role === 'B'))
  return <section className="wc-card od" aria-label={target.mode === 'view' ? shown.label : '초안 만들기'}>
    <div className="wc-card-head"><h2>{draft ? draft.title : target.mode === 'view' ? shown.label : `초안 만들기 · ${target.row.title || '기획'}`}</h2><span className="oi-spacer"/><button type="button" className="wc-icon-button" aria-label="닫기" onClick={onClose}><X size={15}/></button></div>
    <div className="od-body">
      {target.mode === 'generate' && !draft && (canGenerate ? <form className="op-editor" onSubmit={generate}>
        <div className="od-kinds" role="radiogroup" aria-label="만들 형식">{Object.entries(DRAFT_KINDS).map(([id, item]) => <label key={id} className={kind === id ? 'on' : ''}><input type="radio" name="draft-kind" checked={kind === id} disabled={state.busy} onChange={() => setKind(id)}/>{item.label}</label>)}</div>
        <p className="iw-context">전달한 기획의 확정 훅·필수 장면·CTA를 지켜 초안 1개를 만듭니다. 조건이 빠진 결과는 저장되지 않습니다. 만들 때마다 ContentFlow 쪽 AI 사용료가 발생합니다. {DRAFT_KINDS[kind].scope}</p>
        {references.length > 0 && <div className="od-refs"><small>이 기획에 선택된 레퍼런스</small><ul>{references.map((item, i) => <li key={i}><b>{item.role === 'A' ? 'A 형식' : item.role === 'B' ? 'B 내용' : '참고'}</b>{item.url ? <a href={item.url} target="_blank" rel="noreferrer">{item.title || item.url}</a> : item.title}</li>)}</ul><small>레퍼런스를 바꾸려면 기획 화면에서 A·B를 다시 골라 기획을 저장하고 전달하세요.</small></div>}
        {references.length === 0 && Array.isArray(target.row.references) && <p className="iw-context od-refs">이 기획은 레퍼런스 없이 만든 기획입니다. 새 장면 제안을 기준으로 초안을 만듭니다.</p>}
        {kind !== 'article' && <label>제작 플랫폼<select value={platform} onChange={event => setPlatform(event.target.value)}>{choices.map(item => <option key={item} value={item}>{PLATFORMS[item]}</option>)}</select></label>}
        {kind === 'shortform' && <label>톤<select value={tone} onChange={event => setTone(event.target.value)}>{TONES.map(item => <option key={item}>{item}</option>)}</select></label>}
        {kind === 'shortform' && <label className="od-check"><input type="checkbox" checked={withPackage} onChange={event => setWithPackage(event.target.checked)}/><span>촬영 패키지 포함<small>컷 목록, 촬영 체크리스트, 의심→입증 장면, 댓글·DM 초안까지 만듭니다. {roles.size === 2 ? 'A·B 레퍼런스를 형식·내용으로 나눠 반영합니다.' : '레퍼런스가 A·B 둘 다 있을 때만 레퍼런스별 분석이 들어가고, 지금 기획은 기획 내용만으로 만듭니다.'}</small></span></label>}
        {kind === 'shortform' && withPackage && <><label>영상 형식<select value={format} onChange={event => setFormat(event.target.value)}>{Object.entries(FORMATS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label>제작 방식<select value={visualMode} onChange={event => setVisualMode(event.target.value)}>{Object.entries(VISUAL_MODES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label></>}
        {kind === 'article' && <><label>글 형식<select value={articleType} onChange={event => setArticleType(event.target.value)}>{ARTICLE_TYPES.map(item => <option key={item}>{item}</option>)}</select></label>
          <label>분량<select value={wordCount} onChange={event => setWordCount(event.target.value)}>{WORD_COUNTS.map(item => <option key={item}>{item}</option>)}</select></label>
          <KeywordIdeas brandId={brandId} request={request} topic={target.row.title || ''}/></>}
        {state.error && <p role="alert" className="iw-alert">{state.error}</p>}
        <div className="iw-actions"><button type="submit" className="iw-button iw-primary" disabled={state.busy}>{state.busy ? '만드는 중… (1~2분)' : `${DRAFT_KINDS[kind].label} 만들기`}</button></div>
      </form> : <p className="iw-context" role="status">{blockedReason}</p>)}
      {target.mode === 'view' && !draft && (state.error ? <p role="alert" className="iw-alert">{state.error}</p> : <p className="iw-context">불러오는 중…</p>)}
      {draft && <>
        {target.mode === 'generate' && <p role="status" className="iw-notice">{shown.label}을 만들어 제작 보드에 저장했습니다.</p>}
        {edited && !editing && <p role="status" className="iw-notice">수정한 문구를 저장했습니다.</p>}
        {canWrite && draft.itemId != null && !editing && <div className="iw-actions"><button type="button" className="iw-button" onClick={() => { setEditing(true); setEdited(false) }}>문구 수정</button></div>}
        {editing && <DraftEditor draft={draft} brandId={brandId} request={request} onClose={() => setEditing(false)} onSaved={next => { setState({ draft: next, busy: false, error: '' }); setEditing(false); setEdited(true) }}/>}
        {draft.scripts.map((script, index) => <Script key={index} script={script} index={index} total={draft.scripts.length}/>)}
        {draft.image && <ImageBrief image={draft.image}/>}
        {draft.article && <Article article={draft.article}/>}
        {draft.article && draft.itemId != null && <NaverPublish key={draft.itemId} itemId={draft.itemId} brandId={brandId} canWrite={canWrite} request={request} edited={edited}/>}
        {draft.itemId != null && <GenerationJobs itemId={draft.itemId} brandId={brandId} canWrite={canWrite} request={request}/>}
        {native && <p className="iw-context"><a href={native} target="_blank" rel="noreferrer">ContentFlow에서 열기 ({shown.next}) <ExternalLink size={12}/></a></p>}
      </>}
    </div>
  </section>
}
