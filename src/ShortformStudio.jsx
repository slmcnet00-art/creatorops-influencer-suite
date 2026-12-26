import { useState, useRef, useEffect } from 'react'
import { Clapperboard, ArrowRight, ExternalLink, Copy, Download, Check, Film, FileText, ClipboardCheck, MessageSquare, History, X } from 'lucide-react'
import { getAuthenticatedApiHeaders } from './backendSync.js'
import ReferenceVideoEvidence from './ReferenceVideoEvidence.jsx'
import { analyzedReference, provenReferenceApplications } from '../shared/referenceVideoAnalysis.js'
import { SHORTFORM_STRUCTURES, SHORTFORM_HOOKS, referenceAssessment, shortformReferenceThumbnail, normalizePlanningInput, saveShortformPlan, shortformPlanText, updateShortformPlanFeedback } from '../shared/shortformPlanning.js'
import './shortformStudio.css'
const base = import.meta.env.VITE_CREATOROPS_API_BASE_URL || ''
const emptyFeedback = () => ({ views:'', likes:'', comments:'', purchases:'', source:'', measuredAt:'', lesson:'' })
const tabNames = ['조합·후킹', '컷별 대본', '촬영 체크리스트', '캡션·DM', '피드백·다음 실험']
function initialInput(campaign, brand) {
  const brief = brand?.brief || {}
  if (campaign?.shortformDraft) return { requireVideoAnalysis: false, ...campaign.shortformDraft }
  return { goal: 'exposure', duration: 30, structures: ['문제해결형'], hooks: ['상식 파괴'], references: {}, allowUnverified: false, requireVideoAnalysis: false, brand: { industry: (brief.categories || []).join?.(', ') || '', product: campaign?.product || brief.product || '', target: campaign?.targetPersona || brief.persona || '', difference: campaign?.oneMessage || brief.differentiator || '', cta: brief.cta || '', proof: '', confirmedHook: '', mustKeep: '' } }
}
function ReferenceSlot({ role, reference, onChoose, onChange, goal, busy, canAnalyze, onAnalyze }) {
  const status = referenceAssessment(reference, goal)
  return <section className={`sf-reference sf-reference-${role.toLowerCase()}`} aria-label={`${role} 레퍼런스`}>
    <div className="sf-reference-heading"><span className="sf-role">{role}</span><div><h4>{role === 'A' ? '형식을 가져올 영상' : '내용을 가져올 영상'}</h4><p>{role === 'A' ? '첫 장면 · 컷 길이 · 리듬 · 화면 배치' : '주제 · 문제 제기 · 설명의 흐름'}</p></div></div>
    {reference ? <><div className="sf-source">{shortformReferenceThumbnail(reference) ? <img className={reference.platform === 'YouTube' ? 'wide' : 'square'} src={shortformReferenceThumbnail(reference)} alt="" loading="lazy" onError={e => { e.currentTarget.hidden = true }}/>:<Film size={22}/>}<div><strong>{reference.title || reference.name}</strong><p>{reference.platform} · {status.views === null ? '조회수 미확인' : `${status.views.toLocaleString()}회`}</p><small>{status.basis} · {reference.viewsAsOf || reference.collectedAt || '수집 시점 미확인'}</small></div><a aria-label={`${role} 원본 영상 열기`} href={reference.url} target="_blank" rel="noreferrer"><ExternalLink size={16}/></a></div><label>원본을 보고 확인한 장면·멘트<textarea value={reference.observation || ''} onChange={e => onChange({ ...reference, observation: e.target.value })} placeholder={role === 'A' ? '예: 첫 1초 양쪽 결과 제시 → 2초마다 손동작 전환. 직접 본 내용만 기록하세요.' : '예: 왜 필요한가? → 사용 과정 → 결과 → 선택 이유. 직접 확인한 내용만 기록하세요.'}/></label><small>{status.analysis}</small>{goal !== 'exposure' && <details className="sf-conversion"><summary>구매 성과 자료가 있다면 기록</summary>{[['purchases','구매 수'],['source','자료 출처'],['measuredAt','측정일']].map(([key,label]) => <label key={key}>{label}<input type={key === 'purchases' ? 'number' : key === 'measuredAt' ? 'date' : 'text'} min={key === 'purchases' ? '0' : undefined} value={reference.conversionEvidence?.[key] || ''} onChange={e => onChange({ ...reference, conversionEvidence:{ ...reference.conversionEvidence, [key]:e.target.value } })}/></label>)}</details>}</> : <div className="sf-empty-source"><Film size={26}/><p>라이브러리에서 참고할 영상을 선택하세요. 비워두면 새 장면으로 제안합니다.</p></div>}
    {Number(reference?.duration) > 180 && <p className="sf-help" role="note">이 영상은 3분을 넘어 자동 영상 분석을 할 수 없습니다. 3분 이하 영상을 고르거나, 사용 권한이 있는 MP4를 올려주세요.</p>}
    <ReferenceVideoEvidence reference={reference} role={role} busy={busy} canAnalyze={canAnalyze} onAnalyze={onAnalyze}/>
    <button type="button" className="secondary-button" onClick={onChoose}>{reference ? '다른 영상 선택' : `${role} 영상 선택`}<ArrowRight size={14}/></button>
  </section>
}
function CopyBlock({ title, value, onCopy }) { return <section className="sf-copy"><div><h4>{title}</h4><button type="button" onClick={() => onCopy(value)}><Copy size={14}/>복사</button></div><p>{value}</p></section> }
export default function ShortformStudio({ campaigns = [], brand, picked = {}, resume, onBrowse, onOpenGuides, onSave, onBeforeExecute, canWrite = false }) {
  const [campaignId, setCampaignId] = useState(String(campaigns.some(c => String(c.id) === String(resume?.campaignId)) ? resume.campaignId : campaigns[0]?.id || ''))
  const campaign = campaigns.find(c => String(c.id) === campaignId)
  const [form, setForm] = useState(() => resume?.input || initialInput(campaigns.find(c => String(c.id) === String(resume?.campaignId)) || campaigns[0], brand)), [record, setRecord] = useState(() => campaign?.shortformPlans?.find(r => r.id===campaign?.shortformSelectedPlanId) || null)
  const [tab, setTab] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [checked, setChecked] = useState(() => record?.checklist || {}), [showHistory, setShowHistory] = useState(false)
  const [feedback, setFeedback] = useState(() => record?.feedback || emptyFeedback())
  const [dismissedPicks, setDismissedPicks] = useState({})
  const [analysisRoles, setAnalysisRoles] = useState([])
  const references = Object.fromEntries(['A', 'B'].map(role => [role, picked[role] && picked[role] !== dismissedPicks[role] ? { ...picked[role], ...(form.references?.[role]?.url === picked[role].url ? { observation: form.references[role].observation, videoAnalysis: form.references[role].videoAnalysis, analysisReceiptId: form.references[role].analysisReceiptId } : {}) } : form.references?.[role]]))
  const input = { ...form, requireVideoAnalysis: form.requireVideoAnalysis !== false, references }, plan = record?.plan ? { ...record.plan, referenceApplications: provenReferenceApplications(record.plan, record.input) } : null
  const outputRef = useRef(null), errorRef = useRef(null)
  useEffect(() => { if (record?.id) outputRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' }) }, [record?.id])
  useEffect(() => { if (error) errorRef.current?.focus() }, [error])
  const updateBrand = (key, value) => setForm(f => ({ ...f, brand: { ...f.brand, [key]: value } }))
  const updateReference = (role, value) => setForm(f => ({ ...f, references: { ...references, [role]: value } }))
  const toggle = (key, value) => setForm(f => ({ ...f, [key]: f[key].includes(value) ? f[key].filter(x => x !== value) : [...f[key], value] }))
  const copy = async value => { try { await navigator.clipboard.writeText(value); setNotice('복사했습니다.') } catch { setError('복사 권한을 확인하거나 아래 내용을 직접 선택해 복사해주세요.') } }
  const save = async (next = record) => {
    setError(''); setNotice(''); setBusy(true)
    try {
      if (!canWrite || !campaign) throw Error('편집 가능한 캠페인을 선택해주세요.')
      const updated = next ? saveShortformPlan(campaign, next) : campaign
      await onSave(campaignId, next ? { workflowStatus:updated.workflowStatus, shortformDraft:validatedToForm(next.input), shortformPlans:updated.shortformPlans, guideReferences:updated.guideReferences, shortformSelectedPlanId:updated.shortformSelectedPlanId } : {shortformDraft:input})
      if (next) { setForm(validatedToForm(next.input)); setDismissedPicks(picked); setRecord(next) }
      setNotice(next ? '캠페인에 기획안을 저장했습니다. 다음 전략·가이드 생성 시 선택한 기획이 연결됩니다.' : '입력 초안을 캠페인에 저장했습니다.')
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const saveFeedback = async next => {
    setError(''); setNotice(''); setBusy(true)
    try {
      if (!canWrite || !campaign) throw Error('편집 가능한 캠페인을 선택해주세요.')
      await onSave(campaignId, {shortformPlans:updateShortformPlanFeedback(campaign,next)})
      setRecord(next); setNotice('선택한 이력에 실제 결과와 피드백을 저장했습니다.')
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const analyzeReference = async (role, reference, file, refresh = Boolean(reference?.videoAnalysis)) => {
    if (!campaign || !canWrite) throw Error('분석을 연결할 편집 가능한 캠페인을 선택해주세요.')
    setAnalysisRoles(roles => [...new Set([...roles, role])])
    try {
      await onBeforeExecute?.()
      let upload
      if (file) {
        if (file.size > 20 * 1024 * 1024 || !/\.mp4$/i.test(file.name)) throw Error('180초·20MB 이하의 MP4를 선택해주세요.')
        const base64 = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(Error('영상 파일을 읽지 못했습니다.')); reader.readAsDataURL(file) })
        upload = { mimeType: 'video/mp4', base64 }
      }
      const response = await fetch(`${base}/ai/reference-video-analysis`, { method: 'POST', headers: await getAuthenticatedApiHeaders(), signal: AbortSignal.timeout(230000), body: JSON.stringify({ campaignId, reference: { url: reference.url }, upload, refresh }) })
      const payload = await response.json(); if (!response.ok) throw Object.assign(Error(payload.message || '원본 영상 분석에 실패했습니다. MP4 업로드로 다시 시도할 수 있습니다.'), { status: response.status })
      const next = { ...reference, videoAnalysis: payload.data, analysisReceiptId: payload.data.receiptId }
      setForm(f => ({ ...f, references: { ...f.references, [role]: next } }))
      return next
    } finally { setAnalysisRoles(roles => roles.filter(r => r !== role)) }
  }
  const analyzeChosenReference = async (role, reference, file) => { setError(''); try { await analyzeReference(role, reference, file); setNotice(`${role} 원본의 화면·음성·시간대별 근거를 분석했습니다.`) } catch (e) { setError(e.name === 'TimeoutError' ? '영상 분석 응답이 지연됐습니다. 결과를 확인한 뒤 다시 시도해주세요.' : e.message) } }
  const generate = async e => { e.preventDefault(); setError(''); setNotice(''); if (!campaign || !canWrite) { setError('편집 가능한 캠페인을 선택해주세요.'); return }
    try {
      // Validate the brief/URLs before paid analysis; do not silently enable draft mode for generation.
      normalizePlanningInput({ ...input, requireVideoAnalysis: false, allowUnverified: true })
      setBusy(true)
      await onBeforeExecute?.()
      let nextReferences = references
      if (input.requireVideoAnalysis) {
        const roles = ['A', 'B'].filter(role => references[role]?.url)
        // The provider is often briefly overloaded; a finished analysis is cached, so one more try only repeats the role that failed.
        const analyzeOnce = async role => [role, analyzedReference(references[role]) ? references[role] : await analyzeReference(role, references[role], null, false).catch(error => error.status >= 500 || error.name === 'TimeoutError' ? analyzeReference(role, references[role], null, false) : Promise.reject(error))]
        const results = await Promise.allSettled(roles.map(analyzeOnce))
        const failures = results.flatMap((result,index) => result.status === 'rejected' ? [`${roles[index]}: ${result.reason?.message || '영상 분석 실패'}`] : [])
        if (failures.length) throw Error(failures.join(' / ') + ' — 급하면 위의 「실제 영상·음성 분석 후 조합하기」를 끄고 검증 전 초안으로 먼저 만들 수 있습니다.')
        nextReferences = { ...references, ...Object.fromEntries(results.map(result => result.value)) }
      }
      const validated = normalizePlanningInput({ ...input, references: nextReferences })
      const response = await fetch(`${base}/ai/shortform-plan`, { method: 'POST', headers: await getAuthenticatedApiHeaders(), body: JSON.stringify({ campaignId, input: validatedToForm(validated) }) })
      const payload = await response.json(); if (!response.ok) throw Error(payload.message || '생성에 실패했습니다. 입력값과 연결을 확인해주세요.')
      const next = { ...payload.data, id: crypto.randomUUID(), checklist: {}, feedback: null };
      const saved = saveShortformPlan(campaign, next);
      await onSave(campaignId, { workflowStatus:'planned', shortformDraft: validatedToForm(validated), shortformPlans: saved.shortformPlans, guideReferences: saved.guideReferences, shortformSelectedPlanId: saved.shortformSelectedPlanId });
      setRecord(next); setForm(validatedToForm(validated)); setDismissedPicks(picked); setChecked({}); setFeedback(emptyFeedback()); setTab(0); setNotice('검토한 촬영 패키지를 캠페인에 저장했습니다. 전략·개별 가이드·자체 제작에서 같은 기획을 사용합니다. 공유 DB 동기화 상태도 확인해주세요.')
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const download = () => { const url = URL.createObjectURL(new Blob([shortformPlanText(record)], { type: 'text/plain;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = `${plan.title.replace(/[<>:"/\\|?*]/g, '')}-촬영가이드.txt`; a.click(); URL.revokeObjectURL(url) }
  const loadRecord = saved => { setRecord(saved); setForm(validatedToForm(saved.input)); setDismissedPicks(picked); setChecked(saved.checklist || {}); setFeedback(saved.feedback || emptyFeedback()); setShowHistory(false); setTab(0); setNotice('저장된 기획안을 열었습니다.') }
  return <div className="sf-studio">
    <header className="sf-header"><div><h3><Clapperboard size={23}/>숏폼 기획 스튜디오</h3><p>잘된 영상의 형식과 내용을 나눠 보고, 우리 제품에 맞는 촬영안으로 연결합니다.</p></div><button type="button" className="secondary-button" onClick={() => setShowHistory(!showHistory)} aria-expanded={showHistory}><History size={16}/>기획 이력 {campaign?.shortformPlans?.length || 0}</button></header>
    <ol className="sf-steps" aria-label="숏폼 기획 순서"><li>1. 레퍼런스 검증</li><li>2. 형식 × 내용 조합</li><li>3. 촬영 패키지</li><li>4. 캠페인 저장·개별 가이드</li><li>5. 실제 결과 피드백</li></ol>
    <p className="sf-help">촬영 패키지는 캠페인의 공통 촬영안입니다. 생성한 패키지는 캠페인에 자동 저장됩니다. 공유 DB 동기화를 확인한 뒤 ‘인플루언서별 가이드로 이동’으로 이어가세요. 개별 가이드는 확정 훅·필수 장면·CTA와 A/B 레퍼런스를 유지하고 크리에이터별 말투·촬영 방식을 조정합니다.</p>
    <div className="sf-campaign"><label>저장할 캠페인<select value={campaignId} disabled={busy} onChange={e => { const c = campaigns.find(c => String(c.id) === e.target.value); setCampaignId(e.target.value); setForm(initialInput(c, brand)); setDismissedPicks(picked); const saved = c?.shortformPlans?.find(r => r.id === c.shortformSelectedPlanId) || null; setRecord(saved); setChecked(saved?.checklist || {}); setFeedback(saved?.feedback || emptyFeedback()); setTab(0); setError(''); setNotice(''); }}><option value="">캠페인 선택</option>{campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><p>초안·기획 이력은 선택한 캠페인에 저장됩니다. 기존 전략·가이드는 자동으로 덮어쓰지 않습니다.</p></div>
    {showHistory && <section className="sf-history"><div className="sf-row"><h4>캠페인 기획 이력</h4><button type="button" aria-label="이력 닫기" onClick={() => setShowHistory(false)}><X size={16}/></button></div>{!campaign?.shortformPlans?.length && <p>저장된 기획안이 없습니다. 패키지를 생성하고 저장하면 여기에 표시됩니다.</p>}{campaign?.shortformPlans?.map(r => <button type="button" key={r.id} onClick={() => loadRecord(r)}><FileText size={16}/><strong>{r.plan.title}</strong><span>{r.feedback ? '피드백 기록' : '검토 초안'} · {new Date(r.createdAt).toLocaleDateString('ko-KR')}</span></button>)}</section>}
    {notice && !plan && <p role="status" className="sf-notice">{notice}</p>}
    <form noValidate onSubmit={generate} className="sf-input"><fieldset className="sf-input-lock" disabled={busy || analysisRoles.length > 0}>
      <div className="sf-row"><h4>레퍼런스 조합</h4><label>기획 목적<select value={form.goal} onChange={e => setForm({ ...form, goal: e.target.value })}><option value="exposure">노출 · 조회수</option><option value="conversion">전환 · 문의·구매</option><option value="mixed">노출 + 전환</option></select></label></div>
      <div className="sf-reference-pair">{['A', 'B'].map(role => <ReferenceSlot key={role} role={role} reference={references[role]} goal={form.goal} busy={busy || analysisRoles.length > 0} canAnalyze={Boolean(campaign && canWrite)} onAnalyze={analyzeChosenReference} onChoose={() => onBrowse(role, input, campaignId)} onChange={r => updateReference(role, r)}/>)}</div>
      <label className="sf-check"><input type="checkbox" checked={input.requireVideoAnalysis} onChange={e => setForm({ ...form, requireVideoAnalysis: e.target.checked })}/>실제 영상·음성 분석 후 조합하기 (1~3분 더 걸립니다)</label><p className="sf-help">레퍼런스는 A·B 둘 다, 하나만, 또는 없이도 만들 수 있습니다. 고르지 않은 쪽은 새 장면으로 제안합니다. 분석이 없는 선택 영상은 생성 전에 자동 분석합니다. 접근이 막히면 MP4로 분석해주세요. 이 옵션을 끄면 수동 관찰·검증 전 초안 모드이며 실영상 분석 완료로 표시되지 않습니다.</p>
      <label className="sf-check"><input type="checkbox" checked={form.allowUnverified} onChange={e => setForm({ ...form, allowUnverified: e.target.checked })}/>성과·장면 미확인 자료는 검증 전 기획 초안으로 사용</label><p className="sf-help">노출 참고 기준은 조회수 50만 회입니다. 전환 자료는 낮은 조회수여도 구매 수·자료 출처·측정일이 있어야 근거로 구분합니다. 제공되지 않은 저장·공유 수는 미확인으로 남습니다.</p>
      <details className="sf-brand" open><summary>브랜드 소스 · 확정할 내용</summary><div className="sf-fields">{[['industry','업종'],['product','제품'],['target','타겟'],['difference','차별점'],['cta','확정 CTA']].map(([key,label]) => <label key={key}>{label}<textarea aria-label={label} required rows={2} value={form.brand[key]} onChange={e => updateBrand(key, e.target.value)} placeholder={key === 'cta' ? '예: 댓글에 ‘정보’를 남겨주시면 DM으로 링크 보내드릴게요.' : `${label} 입력`}/></label>)}<label>실제 증거·사용 경험<textarea value={form.brand.proof} onChange={e => updateBrand('proof', e.target.value)} placeholder="직접 확인한 사용 경험·제품 자료·후기와 출처. 없으면 비워두세요."/></label><label>확정 훅 (그대로 유지)<textarea value={form.brand.confirmedHook} onChange={e => updateBrand('confirmedHook', e.target.value)}/></label><label>반드시 유지할 내용 (그대로 유지)<textarea value={form.brand.mustKeep} onChange={e => updateBrand('mustKeep', e.target.value)} placeholder="예: 4시간 뒤 같은 조명에서 반쪽 비교"/></label></div></details>
      <div className="sf-options"><label>영상 길이<select value={form.duration} onChange={e => setForm({ ...form, duration: Number(e.target.value) })}>{[15,30,45,60,90].map(v => <option key={v} value={v}>{v}초</option>)}</select></label><fieldset><legend>영상 구조 (복수 선택)</legend>{SHORTFORM_STRUCTURES.map(v => <label className="sf-chip" key={v}><input type="checkbox" checked={form.structures.includes(v)} onChange={() => toggle('structures',v)}/>{v}</label>)}</fieldset><fieldset><legend>후킹 방식 (복수 선택)</legend>{SHORTFORM_HOOKS.map(v => <label className="sf-chip" key={v}><input type="checkbox" checked={form.hooks.includes(v)} onChange={() => toggle('hooks',v)}/>{v}</label>)}</fieldset></div>
      {!campaign && <p className="sf-help" role="status">생성하려면 먼저 저장할 캠페인을 선택해주세요.</p>}{campaign && !canWrite && <p className="sf-help" role="status">현재 계정은 읽기 전용입니다. 캠페인 편집 권한이 있는 계정에서 생성할 수 있습니다.</p>}
      {error && <p role="alert" tabIndex={-1} ref={errorRef} className="sf-error">{error}</p>}
      {(busy || analysisRoles.length > 0) && <p role="status" className="sf-notice">{analysisRoles.length ? `${analysisRoles.join('·')} 원본 영상·음성 분석 중… 완료 후 A 형식 × B 내용으로 기획합니다.` : '분석 근거를 연결해 촬영안을 생성·검토 중…'}</p>}
      <div className="sf-actions"><p>업종·제품·타겟·차별점·확정 CTA는 필수입니다. 레퍼런스는 선택 사항입니다. 고른 영상은 장면 관찰을 적거나 검증 전 초안 사용을 선택한 뒤 생성해주세요.</p><button type="button" className="secondary-button" disabled={!campaign || !canWrite || busy} onClick={() => save(null)}>입력 초안 저장</button><button type="submit" className="primary-button" disabled={!campaign || !canWrite || busy}><Clapperboard size={16}/>{busy ? '촬영안 생성·검토 중…' : '조합 기획·촬영 패키지 생성'}</button></div>
    </fieldset></form>
    {plan && <section ref={outputRef} className="sf-output" aria-label="촬영 패키지">{error && <p role="alert" className="sf-error">{error}</p>}{notice && <p role="status" className="sf-notice">{notice}</p>}<div className="sf-output-head"><div><h3>{plan.title}</h3><p>{record.input.requireVideoAnalysis ? '실영상 분석 연결' : '검증 전 초안 · 원본 영상 미분석'} · {record.editorialReview?.status || '검토 초안'} · {record.input.duration}초 · 정책 {record.policyVersion || '미확인'}</p>{record.editorialReview?.claimsToCheck?.length > 0 && <p className="sf-claims" role="note">게시 전 근거 확인이 필요한 표현: {record.editorialReview.claimsToCheck.join(' · ')} — 입력한 차별점에 없는 단정 표현입니다. 근거가 없으면 바꿔주세요.</p>}</div><div className="sf-buttons">{onOpenGuides && <button type="button" title="현재 기획을 캠페인에 저장·선택한 뒤 인플루언서별 가이드로 이동합니다." disabled={campaign?.shortformSelectedPlanId !== record.id} onClick={() => onOpenGuides(campaignId)}>인플루언서별 가이드로 이동<ArrowRight size={15}/></button>}<button type="button" onClick={() => copy(shortformPlanText(record))}><Copy size={15}/>전체 복사</button><button type="button" onClick={download}><Download size={15}/>가이드 다운로드</button><button type="button" className="primary-button" disabled={!canWrite || busy} onClick={() => save({ ...record, checklist: checked })}>캠페인에 저장</button></div></div>
      <nav className="sf-output-tabs" aria-label="촬영 패키지 구성">{tabNames.map((name,i) => <button type="button" key={name} aria-pressed={tab === i} onClick={() => setTab(i)}>{[<Clapperboard size={16}/>,<Film size={16}/>,<ClipboardCheck size={16}/>,<MessageSquare size={16}/>,<Check size={16}/>][i]}{name}</button>)}</nav>
      {tab === 0 && <div className="sf-result"><p className="sf-summary">{plan.summary}</p>{plan.referenceApplications?.length > 0 && <section className="sf-evidence-map"><h4>원본 분석 → 새 촬영안 적용</h4>{plan.referenceApplications.map((a,i) => <p key={i}><strong>{a.evidenceId} → {a.shotIndices.map(n => `${n + 1}번 컷`).join(' · ')}</strong><br/>{a.role === 'A' ? '형식' : '내용'}: {a.takeaway}</p>)}</section>}<dl className="sf-combination">{[['A에서 가져온 형식',plan.combination.fromA],['B에서 가져온 내용',plan.combination.fromB],['우리만의 새 기획',plan.combination.newIdea],['그대로 차용하지 않을 것',plan.combination.doNotCopy]].map(([k,v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><h4>첫 1초 후킹 3안</h4><div className="sf-hooks">{plan.hooks.map((h,i) => <article key={i}><small>{h.formula}</small><h4>{h.copy}</h4><p>{h.visual}</p></article>)}</div><h4>구매 의심을 어떻게 입증할까?</h4>{plan.doubts.map((d,i) => <div className="sf-proof" key={i}><strong>{d.question}</strong><p>장면: {d.proofShot}</p><p>셀링포인트: {d.sellingPoint}</p><small>근거: {d.evidence}</small></div>)}</div>}
      {tab === 1 && <div className="sf-result"><p className="sf-help">아래는 새로 촬영할 제안 장면입니다. A/B 표시는 차용한 구조의 역할이며 원본 촬영 내용의 확정이 아닙니다.</p><div className="sf-timeline">{plan.timeline.map((s,i) => <article key={i}><div className="sf-time">{s.start}–{s.end}초<small>{s.sourceRole === 'new' ? '새 장면' : `${s.sourceRole} 구조 응용`}</small></div><div><h4>{s.visual}</h4><dl><div><dt>멘트</dt><dd>{s.narration}</dd></div><div><dt>자막</dt><dd>{s.subtitle}</dd></div><div><dt>오디오·전환</dt><dd>{s.audio} · {s.transition}</dd></div></dl></div></article>)}</div></div>}
      {tab === 2 && <div className="sf-result"><div className="sf-row"><h4>촬영 전 확인</h4><span>{Object.values(checked).filter(Boolean).length}/{plan.checklist.length} 완료</span></div><div className="sf-checklist">{plan.checklist.map((row,i) => <label className={checked[i] ? 'is-done' : ''} key={i}><input type="checkbox" checked={Boolean(checked[i])} onChange={e => setChecked({ ...checked,[i]:e.target.checked })}/><strong>{row.category}</strong><span>{row.item}</span></label>)}</div></div>}
      {tab === 3 && <div className="sf-result"><p className="sf-help">아래는 복사해 검토할 문구입니다. 댓글·DM은 자동 발송되지 않습니다. 최저가·혜택은 실제 조건을 확인한 경우에만 사용하세요.</p><CopyBlock title="업로드 본문" value={plan.caption} onCopy={copy}/><CopyBlock title="해시태그" value={plan.hashtags.join(' ')} onCopy={copy}/><div className="sf-row"><h4>DM 자료·메시지 초안</h4><span>댓글 키워드: {plan.dm.keyword}</span></div><CopyBlock title="첫 DM" value={plan.dm.message} onCopy={copy}/><CopyBlock title="후속 답장" value={plan.dm.followUp} onCopy={copy}/></div>}
      {tab === 4 && <div className="sf-result"><dl className="sf-combination">{Object.entries({ '비교할 변수':plan.experiment.variable,'A안':plan.experiment.variantA,'B안':plan.experiment.variantB,'확인 지표':plan.experiment.metric,'측정 시점':plan.experiment.reviewAt,'다음 판단':plan.experiment.decision }).map(([k,v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><h4>게시 후 실제 결과 기록</h4><p className="sf-help">사용자 제공 결과로 저장됩니다. 자동 검증 또는 운영 원칙 승인이 아닙니다.</p><div className="sf-fields">{[['views','조회수'],['likes','좋아요'],['comments','댓글'],['purchases','구매 수']].map(([key,label]) => <label key={key}>{label}<input type="number" min="0" step="1" value={feedback[key]} onChange={e => setFeedback({ ...feedback,[key]:e.target.value })} placeholder="미확인"/></label>)}<label>측정일<input type="date" value={feedback.measuredAt} onChange={e => setFeedback({ ...feedback,measuredAt:e.target.value })}/></label><label>자료 출처<input value={feedback.source} onChange={e => setFeedback({ ...feedback,source:e.target.value })} placeholder="게시물 URL 또는 제공받은 인사이트 자료"/></label><label>배운 점·다음에 바꿀 한 가지<textarea value={feedback.lesson} onChange={e => setFeedback({ ...feedback,lesson:e.target.value })}/></label></div><button type="button" className="secondary-button" disabled={!canWrite || busy} onClick={() => { if (!feedback.source || !feedback.measuredAt || !feedback.lesson || ['views','likes','comments','purchases'].some(k => feedback[k] !== '' && (!Number.isSafeInteger(Number(feedback[k])) || Number(feedback[k]) < 0))) { setError('측정일·출처·배운 점을 채우고 수치는 0 이상 정수로 입력해주세요.'); return } const next = { ...record, checklist:checked, feedback:{ ...feedback,provenance:'user-reported' } }; saveFeedback(next) }}>실제 결과·피드백 저장</button></div>}
      <details className="sf-approvals"><summary>출처·검증 범위·확인할 내용</summary>{record.input.references.map(r => <p key={r.role}><strong>{r.role}: {r.title}</strong> · {referenceAssessment(r, record.input.goal).basis}<br/><a href={r.url} target="_blank" rel="noreferrer">원본 열기</a> · {r.observation ? '사용자 제공 장면 관찰' : '장면 확인 전 제안'}</p>)}{plan.openQuestions.map((q,i) => <p key={i}>{q}</p>)}{record.learningApplications?.map((a,i) => <p key={i}><strong>학습 원칙: {a.quote}</strong><br/>{a.application}</p>)}</details>
    </section>}
  </div>
}
function validatedToForm(input) { return { ...input, references: Array.isArray(input.references) ? Object.fromEntries(input.references.map(r => [r.role,r])) : input.references } }
