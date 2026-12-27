import { referenceKey } from './referenceCollection.js'
import { analyzedReference, referenceAnalysisText, validateReferenceApplications, provenReferenceApplications } from './referenceVideoAnalysis.js'

// Absolute product claims ("no white cast", "zero irritation", "worry-free") that the brand input never made. Not a hard
// failure: the server asks for one rewrite and, if any remain, lists them for the person to check before publishing.
const ABSOLUTE_CLAIM = /걱정\s*(없|끝)|안심(하|할|해|!)|자극\s*제로|무자극|100\s*%|부작용\s*(이|도)?\s*없|(백탁|자극|트러블|끈적임)\s*(이|도)?\s*없|효과\s*(확실|직빵|보장)|진짜\s*[가-힣]*\s*효과|국내\s*1위|유일한/g
export function unsupportedClaims(plan, input) {
  const squeeze = text => String(text || '').replace(/\s+/g, '')
  const supplied = squeeze(JSON.stringify(input?.brand || {}))
  const copy = [plan?.title, plan?.summary, plan?.caption, ...(plan?.hooks || []).map(h => h?.copy), ...(plan?.timeline || []).flatMap(s => [s?.narration, s?.subtitle]), ...(plan?.hashtags || []), plan?.dm?.message, plan?.dm?.followUp].filter(Boolean).join('\n')
  // For skin-care and health products, feel-and-effect words the brand never used are claims too.
  const care = /피부|화장|선크림|크림|세럼|스킨|로션|뷰티|영양제|건강기능/.test(supplied)
  const found = [...(copy.match(ABSOLUTE_CLAIM) || []), ...(care ? copy.match(/촉촉|보습|수분\s*(충전|공급|감)|진정|미백|주름|탄력|피부\s*장벽|트러블\s*(완화|케어)|항산화|저자극|순한|순하/g) || [] : [])]
  return [...new Set(found.map(text => text.trim()).filter(text => !supplied.includes(squeeze(text))))].slice(0, 8)
}
export const BANNED_CERTAINTY_PHRASES = ['걱정 끝', '하나로 해결', '무조건 효과', '효과가 입증', '구매 보장', '조회수 보장']
export const SHORTFORM_STRUCTURES = ['템플릿형', '비포애프터형', '밈·이벤트형', '정보제공형', '문제해결형', '스토리텔링형', '캡션형']
export const SHORTFORM_HOOKS = ['상식 파괴', '구체화', '자아 훔쳐내기', '금지·위험', '권위 부여', '마인드리딩', '결론 숨김']
export const SHORTFORM_PRINCIPLES = ['구체적 숫자', '특이한 장면', '유행 음악', '유행 장면', '박자에 맞추기', '첫 1초', '의외성·되감기', '스토리텔링', '감성', '댓글 참여', '언매칭', '친근함', '특이한 배경', '대중적 표현', '가치 깎기', '트렌드 변형', '팔로우할 이유', '변화서사']
export const SHORTFORM_PROOF_TYPES = ['고객 후기', '경력', '수상', '유명인 사용', '협력관계·규모', '기사', '지인 추천', '누적 판매', '반품 이력', '재구매율', '전문기관 인증', '학력·직함', '기부', '원재료', '방문 경험', '가족 사용', '실제 사용 경험']
const fail = message => { throw Object.assign(new Error(message), { status: 422 }) }
const str = (v, max = 3000) => String(v ?? '').trim().slice(0, max)
export function shortformReferenceThumbnail(reference) {
  const key = referenceKey(reference?.url)
  if (!key) return ''
  if (key.startsWith('youtube:')) return `https://i.ytimg.com/vi/${key.split(':')[1]}/hqdefault.jpg`
  const url = reference?.thumbnailUrl || reference?.thumbnail || ''
  try { return new URL(url).protocol === 'https:' ? url : '' } catch { return '' }
}
export function referenceAssessment(reference, goal = 'exposure') {
  const count = reference?.views ?? reference?.viewCount
  const views = count === null || count === undefined || count === '' ? null : Number(count)
  const validViews = Number.isSafeInteger(views) && views >= 0 ? views : null
  const measured = Boolean(reference?.source && Number.isFinite(Date.parse(reference?.viewsAsOf || reference?.collectedAt || reference?.collectedAtIso || '')))
  const conversion = reference?.conversionEvidence
  const conversionVerified = Boolean(conversion?.source && Number.isFinite(Date.parse(conversion?.measuredAt || '')) && Number.isSafeInteger(Number(conversion?.purchases)) && Number(conversion?.purchases) > 0)
  const qualified = Boolean(referenceKey(reference?.url) && ((goal !== 'exposure' && conversionVerified) || (validViews >= 500000 && measured)))
  return { views: validViews, qualified, basis: goal !== 'exposure' && conversionVerified ? '제공된 구매 자료' : qualified ? '조회수 50만 이상 · 수집 시점 기록' : '성과 검증 필요', analysis: analyzedReference(reference) ? '실영상·음성 AI 분석 근거 연결' : reference?.observation?.trim() ? '사용자 제공 장면 관찰' : '메타데이터만 확인 · 장면 분석 미완료' }
}
export function normalizePlanningInput(input = {}) {
  const goal = ['exposure', 'conversion', 'mixed'].includes(input.goal) ? input.goal : 'exposure'
  const duration = Number(input.duration)
  if (![15, 30, 45, 60, 90].includes(duration)) fail('영상 길이를 선택해주세요.')
  const brand = Object.fromEntries(['industry', 'product', 'target', 'difference', 'cta', 'proof', 'confirmedHook', 'mustKeep'].map(key => [key, str(input.brand?.[key])]))
  const requiredBrand = { industry: '업종', product: '제품', target: '타겟', difference: '차별점', cta: '확정 CTA' }
  const missingBrand = Object.keys(requiredBrand).filter(key => !brand[key])
  if (missingBrand.length) fail(`브랜드 소스 5가지 중 필수 입력을 확인해주세요: ${missingBrand.map(key => requiredBrand[key]).join(' · ')}.${missingBrand.includes('difference') ? ' 미확인 차별점은 확인 필요로 입력할 수 있습니다.' : ''}`)
  // A (form) and B (content) are each optional: a plan may lean on both, one, or neither.
  const references = ['A', 'B'].filter(role => input.references?.[role]?.url).map(role => {
    const r = input.references[role]
    if (!referenceKey(r.url)) fail(`${role} 레퍼런스의 원본 영상 링크를 확인해주세요.`)
    return { role, url: r.url, title: str(r.title || r.name, 300), platform: str(r.platform, 30), views: referenceAssessment(r).views, source: str(r.source, 300), viewsAsOf: str(r.viewsAsOf || r.collectedAt || r.collectedAtIso, 100), observation: str(r.observation, 8000), ...(r.analysisReceiptId || r.videoAnalysis?.receiptId ? { analysisReceiptId: str(r.analysisReceiptId || r.videoAnalysis.receiptId, 100) } : {}), ...(analyzedReference(r) ? { videoAnalysis: r.videoAnalysis } : {}), conversionEvidence: r.conversionEvidence ? { source: str(r.conversionEvidence.source, 300), measuredAt: str(r.conversionEvidence.measuredAt, 100), purchases: Number(r.conversionEvidence.purchases) || null } : null }
  })
  if (references.length === 2 && referenceKey(references[0].url) === referenceKey(references[1].url)) fail('A 형식과 B 내용에는 서로 다른 영상을 선택해주세요.')
  if (input.requireVideoAnalysis === true && references.some(r => !analyzedReference(r))) fail('선택한 원본 영상의 실제 분석이 필요합니다. 영상·음성 분석을 실행하거나 접근 가능한 MP4를 올려주세요.')
  const unverified = references.filter(r => !referenceAssessment(r, goal).qualified || (!r.observation && !analyzedReference(r)))
  if (unverified.length && input.allowUnverified !== true) fail(`${unverified.map(r => r.role).join('·')} 레퍼런스에 성과·장면 미확인 자료가 있습니다. 원본을 보고 관찰을 적거나, ‘성과·장면 미확인 자료는 검증 전 기획 초안으로 사용’을 선택해주세요.`)
  return { goal, duration, brand, references, structures: (Array.isArray(input.structures) ? input.structures : []).filter(v => SHORTFORM_STRUCTURES.includes(v)).slice(0, 7), hooks: (Array.isArray(input.hooks) ? input.hooks : []).filter(v => SHORTFORM_HOOKS.includes(v)).slice(0, 7), allowUnverified: unverified.length > 0, requireVideoAnalysis: input.requireVideoAnalysis === true && references.length > 0 }
}
// Models often return a timeline that is a second short or long, or has a small gap. Those are arithmetic slips, not a
// planning failure, so close gaps, cap the first shot at 3s and end on the requested duration instead of rejecting the plan.
export function repairTimeline(timeline, duration) {
  if (!Array.isArray(timeline) || timeline.length < 2 || timeline.some(s => !s || typeof s.start !== 'number' || typeof s.end !== 'number')) return
  const total = timeline.at(-1).end - timeline[0].start
  if (!(total > 0) || total > duration * 2 || total < duration / 2) return
  // More than a quarter off means the model planned for another length: scale every shot instead of stretching one.
  const scale = Math.abs(total - duration) > duration * 0.25 ? duration / total : 1
  const lengths = timeline.map(shot => Math.max((shot.end - shot.start) * scale, 0.5))
  if (lengths[0] > 3) lengths[0] = 3
  if (lengths.length > 2 && lengths.at(-1) > 5 && lengths.at(-1) <= 7) lengths[lengths.length - 1] = 5
  // Put any missing or extra seconds into the longest middle shot, so the hook and the closing CTA keep their length.
  const middle = lengths.map((length, index) => [length, index]).slice(1, lengths.length > 2 ? -1 : undefined).sort((a, b) => b[0] - a[0])[0][1]
  lengths[middle] += duration - lengths.reduce((sum, length) => sum + length, 0)
  if (lengths[middle] < 0.5) return
  let cursor = 0
  timeline.forEach((shot, index) => { shot.start = Math.round(cursor * 10) / 10; cursor += lengths[index]; shot.end = Math.round(cursor * 10) / 10 })
  timeline.at(-1).end = duration
}
export function parseShortformPlan(text, input, { enforceConfirmed = true } = {}) {
  let plan
  try { plan = JSON.parse(String(text).replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '')) } catch { fail('촬영 패키지 형식이 올바르지 않습니다. 다시 생성해주세요.') }
  if (!plan || typeof plan !== 'object') fail('촬영 패키지가 비어 있습니다.')
  repairTimeline(plan.timeline, input.duration)
  for (const key of ['title', 'summary', 'caption']) if (typeof plan[key] !== 'string' || !plan[key].trim()) fail(`${key} 내용이 누락되었습니다.`)
  const roles = new Set(input.references.map(r => r.role))
  if ((roles.has('A') && !plan.combination?.fromA) || (roles.has('B') && !plan.combination?.fromB) || !plan.combination?.newIdea || !plan.combination?.doNotCopy) fail('A 형식·B 내용의 조합 근거가 누락되었습니다.')
  // Nothing can be drawn from a reference that was not chosen.
  for (const [role, key] of [['A', 'fromA'], ['B', 'fromB']]) if (!roles.has(role)) plan.combination[key] = '레퍼런스 없음 · 새로 제안'
  if (!Array.isArray(plan.hooks) || plan.hooks.length !== 3 || plan.hooks.some(h => !h.copy || !h.visual || !h.formula)) fail('첫 1초 후킹 3안을 모두 작성해야 합니다.')
  if (!Array.isArray(plan.timeline) || plan.timeline.length < 3 || plan.timeline.length > 24) fail('컷별 대본이 부족하거나 너무 깁니다.')
  let cursor = 0
  for (const shot of plan.timeline) {
    // Fill what has an obvious default; name exactly what is still missing so the correction pass can fix it.
    if (!shot.transition) shot.transition = '컷'
    if (!shot.audio) shot.audio = shot.narration ? '내레이션' : '무음'
    if (!['A', 'B', 'new'].includes(shot.sourceRole)) shot.sourceRole = 'new'
    const n = plan.timeline.indexOf(shot) + 1
    if (typeof shot.start !== 'number' || typeof shot.end !== 'number' || Math.abs(shot.start - cursor) > 0.01 || shot.end <= shot.start) fail(`컷 타임라인은 0초부터 공백·겹침 없이 이어져야 합니다. (${n}번 컷의 시작·끝 시간 확인)`)
    const missing = [['visual', '장면'], ['narration', '멘트'], ['subtitle', '자막']].filter(([key]) => !shot[key]).map(([, label]) => label)
    if (missing.length) fail(`${n}번 컷에 ${missing.join('·')}이(가) 비어 있습니다. 모든 컷에 장면·멘트·자막을 채워주세요.`)
    if (shot.sourceRole !== 'new' && !roles.has(shot.sourceRole)) shot.sourceRole = 'new'
    cursor = shot.end
  }
  if (Math.abs(cursor - input.duration) > 0.01 || plan.timeline[0].end > 3) fail('첫 컷은 3초 이내이고 전체 길이는 선택한 길이와 같아야 합니다.')
  if (!Array.isArray(plan.doubts) || plan.doubts.length < 1 || plan.doubts.some(d => !d.question || !d.proofShot || !d.sellingPoint || !d.evidence)) fail('구매 의심·입증 장면·셀링포인트·근거를 연결해주세요.')
  const categories = ['장소', '의상', '소품', '그래픽', '오디오', '조명', '촬영', '편집', '확인사항']
  if (!Array.isArray(plan.checklist) || categories.some(c => !plan.checklist.some(row => row.category === c && row.item))) fail('촬영 체크리스트 9개 영역을 모두 작성해야 합니다.')
  if (!Array.isArray(plan.hashtags) || plan.hashtags.some(v => typeof v !== 'string') || !plan.dm?.keyword || !plan.dm?.message || !plan.dm?.followUp || !plan.experiment?.variable || !plan.experiment?.variantA || !plan.experiment?.variantB || !plan.experiment?.metric || !plan.experiment?.reviewAt || !plan.experiment?.decision || !Array.isArray(plan.openQuestions) || plan.openQuestions.some(v => typeof v !== 'string')) fail('캡션·DM 초안·한 변수 비교 실험·확인사항이 누락되었습니다.')
  if (enforceConfirmed) {
    // A reference nobody watched is only a suggestion. Label it ourselves instead of failing the whole plan when the model forgets.
    for (const r of input.references) { const key = r.role === 'A' ? 'fromA' : 'fromB'; if (!r.observation && !analyzedReference(r) && !/미확인|제안|확인 전|가설/.test(plan.combination[key])) plan.combination[key] = `미확인 · 제안: ${plan.combination[key]}` }
    validateReferenceApplications(plan, input)
    const publicCopy = [plan.title, plan.summary, plan.caption, ...plan.hooks.map(h => h.copy), ...plan.timeline.flatMap(s => [s.narration, s.subtitle])].join('\n')
    const supplied = JSON.stringify(input.brand)
    for (const phrase of BANNED_CERTAINTY_PHRASES) if (publicCopy.includes(phrase) && !supplied.includes(phrase)) fail('근거 없이 효과·성과를 단정하는 문구가 있습니다. 비교·검증 질문으로 수정해주세요.')
    // A reference title is someone else's copy. Reject any run of four consecutive title words reused in our public copy.
    const words = text => String(text || '').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim()
    const ourCopy = words(publicCopy), ownWords = words(supplied)
    for (const r of input.references) { const t = words(r.title).split(' '); for (let n = 0; n + 4 <= t.length; n += 1) { const run = t.slice(n, n + 4).join(' '); if (run.length >= 10 && ourCopy.includes(run) && !ownWords.includes(run)) fail('레퍼런스 영상의 제목 문구를 그대로 쓰지 말고 우리 표현으로 바꿔주세요.') } }
    const last = plan.timeline.at(-1)
    if (last.end - last.start > 5) fail('마지막 CTA 컷은 5초 이내로 구성하고 비교·사용 이유에 시간을 배분해주세요.')
  }
  if (enforceConfirmed && input.brand.confirmedHook && !plan.timeline.some(s => s.narration.includes(input.brand.confirmedHook) || s.subtitle.includes(input.brand.confirmedHook))) fail('확정 훅이 컷별 대본에서 바뀌었습니다.')
  if (enforceConfirmed && !plan.caption.includes(input.brand.cta)) fail('확정 CTA가 업로드 캡션에서 바뀌었습니다.')
  if (enforceConfirmed && input.brand.mustKeep && input.brand.mustKeep.split(/\r?\n/).map(v => v.trim()).filter(Boolean).some(line => !plan.timeline.flatMap(shot => [shot.visual, shot.narration, shot.subtitle]).join('\n').includes(line))) fail('반드시 유지할 내용이 컷별 대본에서 누락되었습니다.')
  const allowedUrls = new Set((JSON.stringify(input).match(/https?:\/\/[^\s"<>]+/g) || []).map(u => u.replace(/[).,]+$/, '')))
  if ((JSON.stringify(plan).match(/https?:\/\/[^\s"<>]+/g) || []).some(u => !allowedUrls.has(u.replace(/[).,]+$/, '')))) fail('입력에 없는 링크가 생성되었습니다.')
  plan.referenceApplications = provenReferenceApplications(plan, input)
  return plan
}
export function saveShortformPlan(campaign, record) {
  if (!campaign || !record?.id || !record.input || !record.plan) fail('캠페인과 생성 결과가 필요합니다.')
  record = { ...record, plan: { ...record.plan, referenceApplications: provenReferenceApplications(record.plan, record.input) } }
  const references = [...new Map([...(campaign.guideReferences || []), ...record.input.references.map(r => ({ ...r, analysis: r.observation || '장면 확인 전 기획 참고', source: r.source || '사용자 선택 자료' }))].map(r => [referenceKey(r.url) || r.url, r])).values()]
  if (references.length > 6) fail('캠페인 참고자료가 6개를 초과합니다. 기존 연결을 정리한 뒤 기획을 저장해주세요.')
  return { ...campaign, workflowStatus:'planned', shortformPlans: [record, ...(campaign.shortformPlans || []).filter(p => p.id !== record.id)].slice(0, 30), shortformSelectedPlanId: record.id, guideReferences: references }
}
export function updateShortformPlanFeedback(campaign, record) {
  if (!campaign?.shortformPlans?.some(plan => plan.id === record?.id)) fail('저장된 기획을 다시 열어 피드백을 기록해주세요.')
  return campaign.shortformPlans.map(plan => plan.id === record.id ? { ...plan, checklist:record.checklist, feedback:record.feedback } : plan)
}
export function shortformPlanText(record, { includeEvidence = true } = {}) {
  const p = record.plan, input = record.input
  const body = [`# ${p.title}`, input.requireVideoAnalysis ? '실영상 분석 근거를 연결한 검토 초안' : '검증 전 초안 · 실제 영상 분석 완료가 아님', p.summary, `## 확정 내용 (개별 가이드에서도 유지)\n확정 훅: ${input.brand.confirmedHook || '미지정'}\n필수 장면: ${input.brand.mustKeep || '미지정'}\nCTA: ${input.brand.cta}`, ['A 형식', 'B 내용'].map(label => { const r = input.references.find(r => r.role === label[0]); return r ? `${label}: ${r.title}\n${r.url}` : `${label}: 레퍼런스 없음 · 새로 제안` }).join('\n'), ...input.references.map(r => `${r.role} 성과·출처: 조회수 ${r.views == null ? '미확인' : Number(r.views).toLocaleString()} · ${r.source || '출처 미확인'} · 측정 ${r.viewsAsOf || '미확인'}\n장면 관찰: ${r.observation || (analyzedReference(r) ? '실영상 AI 분석 · 아래 시간대별 근거 참조' : '미확인 · 새 장면 제안으로만 사용')}`), `## 조합\nA: ${p.combination.fromA}\nB: ${p.combination.fromB}\n새 기획: ${p.combination.newIdea}\n차용 제외: ${p.combination.doNotCopy}`, '## 첫 1초 후킹 3안', ...p.hooks.map(h => `${h.copy}\n장면: ${h.visual} · ${h.formula}`), '## 컷별 촬영 대본 (제안)', ...p.timeline.map(s => `${s.start}–${s.end}초\n장면: ${s.visual}\n멘트: ${s.narration}\n자막: ${s.subtitle}\n오디오: ${s.audio}\n전환: ${s.transition}\n차용: ${s.sourceRole}`), '## 구매 의심과 입증', ...p.doubts.map(d => `${d.question}\n장면: ${d.proofShot}\n셀링포인트: ${d.sellingPoint}\n근거: ${d.evidence}`), '## 촬영 체크리스트', ...p.checklist.map(c => `[ ] ${c.category}: ${c.item}`), `## 업로드 캡션\n${p.caption}\n${p.hashtags.join(' ')}`, `## DM 초안 (발송되지 않음)\n댓글 키워드: ${p.dm.keyword}\n${p.dm.message}\n후속: ${p.dm.followUp}`, `## 다음 비교 실험\n변수: ${p.experiment.variable}\nA: ${p.experiment.variantA}\nB: ${p.experiment.variantB}\n지표: ${p.experiment.metric}\n확인 시점: ${p.experiment.reviewAt}\n판단: ${p.experiment.decision}`, `## 확인사항\n${p.openQuestions.join('\n')}`].join('\n\n')
  const evidence = includeEvidence ? input.references.map(r => referenceAnalysisText(r, r.role)).filter(Boolean).join('\n\n') : ''
  const applications = provenReferenceApplications(p, input).map(a => `${a.evidenceId} → ${a.shotIndices.map(i => i + 1).join(', ')}번 컷: ${a.takeaway}`).join('\n')
  return body + (applications ? '\n\n## 원본 분석을 적용한 촬영 컷\n' + applications : '') + (evidence ? '\n\n## 실제 영상 분석 근거\n' + evidence : '')
}
export function shortformCreativeContext(campaign = {}) {
  const selected = campaign.shortformPlans?.find(p => p.id === campaign.shortformSelectedPlanId)
  if (!selected && campaign.shortformCreativeDraftText) return String(campaign.shortformCreativeDraftText).slice(0, 24000)
  const evidence = selected ? selected.input.references.map(r => referenceAnalysisText(r, r.role)).filter(Boolean).join('\n\n') : ''
  return selected ? '\n## Selected shortform creative draft (not product facts or approved performance; retain explicit operator constraints)\n' + (shortformPlanText(selected, { includeEvidence: false }) + (selected.feedback ? '\nUser-reported outcome; not independently verified, not an approved operating principle:\n' + JSON.stringify(selected.feedback) : '')).slice(0, 24000) + (evidence ? '\n## Actual reference video analysis (source observations, not our brand claims)\n' + evidence : '') : ''
}
