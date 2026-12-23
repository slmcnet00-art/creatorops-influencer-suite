import { referenceKey } from './referenceCollection.js'
import { shortformPlanText } from './shortformPlanning.js'
import { analyzedReference, referenceAnalysisText, provenReferenceApplications } from './referenceVideoAnalysis.js'
const fail = message => { throw Object.assign(new Error(message), { status: 422 }) }
export function selectedShortformPlan(campaign = {}) {
  return campaign.shortformPlans?.find(p => p.id === campaign.shortformSelectedPlanId) || null
}
export function shortformGuideConstraints(campaign = {}) {
  const selected = selectedShortformPlan(campaign)
  if (!selected) return campaign.shortformGuideConstraints || null
  const requiredSite = /손등/.test(selected.input.brand.mustKeep || '') ? 'hand' : /반쪽.{0,10}얼굴|얼굴.{0,40}비교|비교.{0,40}얼굴/.test([selected.input.brand.mustKeep || '', ...selected.plan.timeline.map(s => s.visual)].join(' ')) ? 'face' : null
  return { comparisonSite: requiredSite, planId: selected.id, title: selected.plan.title, confirmedHook: selected.input.brand.confirmedHook || '', mustKeep: selected.input.brand.mustKeep || '', cta: selected.input.brand.cta || '', referenceApplications: provenReferenceApplications(selected.plan, selected.input), references: selected.input.references.map(r => ({ role:r.role,url:r.url,title:r.title,views:r.views,source:r.source,viewsAsOf:r.viewsAsOf,observation:r.observation || '', ...(analyzedReference(r) ? { analysisReceiptId:r.videoAnalysis.receiptId,videoAnalysis:r.videoAnalysis } : {}) })) }
}
export function guidePlanStatus(campaign, guide) {
  const selected = selectedShortformPlan(campaign)
  if (!selected && guide?.guide && (guide.shortformPlanId || campaign.workflowStatus === 'references_changed')) return { state:'stale',label:'이전 기획의 가이드 · 새 기획 선택 후 재생성 필요' }
  if (!selected) return { state:'none',label:'숏폼 기획 미선택' }
  if (!guide?.guide) return { state:'pending',label:`적용 예정: ${selected.plan.title}` }
  return guide.shortformPlanId === selected.id ? { state:'linked',label:`적용 기획: ${selected.plan.title}` } : { state:'stale',label:'선택한 숏폼 기획이 변경됨 · 개별 가이드 재생성 필요' }
}
export function strategyPlanStatus(campaign = {}) {
  if (!campaign.influencerStrategy) return {state:'none',label:'전략 생성 전'}
  const currentId = selectedShortformPlan(campaign)?.id || campaign.shortformGuideConstraints?.planId || null
  if (campaign.workflowStatus === 'references_changed' && (!campaign.strategyReferenceSelectionUpdatedAt || campaign.strategyReferenceSelectionUpdatedAt !== campaign.referenceSelectionUpdatedAt)) return {state:'stale',label:'레퍼런스 변경 · 전략 재검토 필요'}
  if (!Object.hasOwn(campaign,'strategyShortformPlanId')) return {state:'unknown',label:'기존 전략 · 적용 기획 버전 미확인'}
  if (campaign.strategyShortformPlanId !== currentId) return {state:'stale',label:'이전 기획의 전략 · 재생성 필요'}
  return {state:'linked',label:currentId ? '현재 기획 적용 전략' : '캠페인 기본 전략'}
}
export function commonGuidePlanStatus(campaign = {}) {
  return guidePlanStatus(campaign, {guide:campaign.generatedContentGuide,shortformPlanId:campaign.contentGuideShortformPlanId})
}
export function currentCampaignStrategy(campaign = {}) {
  return strategyPlanStatus(campaign).state === 'stale' ? '' : String(campaign.influencerStrategy || '')
}
export function individualGuideBase(campaign, commonGuide = '') {
  const selected = selectedShortformPlan(campaign)
  if (selected && (!commonGuide || campaign.contentGuideShortformPlanId !== selected.id)) return shortformPlanText(selected)
  if (!selected && (campaign.contentGuideShortformPlanId || campaign.workflowStatus === 'references_changed')) return ''
  return commonGuide
}
export function assertShortformGuideHandoff(text, campaign = {}) {
  const reject = message => { throw Object.assign(new Error(message), { status: 422, handoffViolation: true }) }
  const constraints = shortformGuideConstraints(campaign)
  if (!constraints) return
  assertReferenceVideoHandoff(text, campaign)
  for (const phrase of [constraints.confirmedHook, constraints.cta].filter(v => String(v).trim())) if (!String(text).includes(phrase.trim())) reject('선택한 숏폼 기획의 확정 훅·CTA가 가이드에서 누락되거나 바뀌었습니다. 다시 생성해주세요.')
  if (constraints.comparisonSite === 'face') {
    const substitutions = String(text).split('\n').filter(line => /손등/.test(line) && !/대체하지|대체 불가|금지|사용하지|바꾸지|대체할 수 없|대체해서는/.test(line))
    if (substitutions.length) reject('얼굴 비교를 손등 테스트로 대체한 가이드입니다. 비교 부위를 유지하거나 담당자의 별도 승인을 받아주세요.')
  }
  for (const line of String(constraints.mustKeep || '').split(/\r?\n/).map(v => v.trim()).filter(Boolean)) {
    // Production directions can add punctuation or descriptive words, but cannot lose ordered conditions.
    const tokens = line.match(/[\p{L}\p{N}]+/gu) || []
    if (tokens.length && !new RegExp(tokens.join('.{0,12}?'), 'su').test(String(text))) reject('선택한 숏폼 기획의 필수 시간·촬영 조건이 개별 가이드에서 누락되었습니다. 다시 생성해주세요.')
  }
}
export function assertReferenceVideoHandoff(text, campaign = {}) {
  const constraints = shortformGuideConstraints(campaign)
  for (const r of (constraints?.references || []).filter(analyzedReference)) {
    const used = (constraints.referenceApplications || []).filter(a => a.role === r.role).map(a => a.evidenceId)
    if (!used.length || !used.some(id => String(text).includes(id))) throw Object.assign(Error(`${r.role} 원본의 시간대별 분석 근거가 전략·가이드에서 누락되었습니다. 적용 장면을 설명해주세요.`), { status: 422, handoffViolation: true })
  }
}
export function shortformHandoffAppendix(campaign = {}) {
  const c = shortformGuideConstraints(campaign)
  if (!c) return ''
  const evidence = (c.references || []).map(r => referenceAnalysisText(r, r.role)).filter(Boolean).join('\n\n')
  return `\n\n## 연결된 숏폼 기획 · 고정 제작 기준 / Linked production requirements\n선택 기획 / Selected plan: ${c.title}\n확정 훅 / Fixed hook: ${c.confirmedHook || '미지정'}\n비교 부위 / Comparison site: ${c.comparisonSite === 'face' ? '얼굴 · 손등으로 임의 대체 금지' : c.comparisonSite === 'hand' ? '손등' : '별도 지정 없음'}\n필수 장면 / Required scenes:\n${c.mustKeep || '미지정'}\n확정 CTA / Fixed CTA: ${c.cta}\n개별 말투·장소·소품은 조정할 수 있지만 위 확정 내용과 비교 조건은 유지합니다. 실제 결과·효과는 촬영 전 미확인이며 새 성과를 보장하지 않습니다.\n${(c.references || []).map(r => `${r.role} 원본 / Original: ${r.title}\n${r.url}`).join('\n')}\n${evidence}`
}
export function normalizePlanningReference(reference = {}) {
  if (/이미지|image/i.test(reference.mediaType || '') || !referenceKey(reference.url)) fail('숏폼 기획에는 원본 영상 링크를 선택해주세요. 이미지·프로필·로그인 페이지는 사용할 수 없습니다.')
  return { ...reference, title: reference.title || reference.name || '선택한 영상', source: reference.source || '레퍼런스 검색 결과 · 공개 수치', views: reference.views ?? reference.viewCount ?? null, viewsAsOf: reference.viewsAsOf || reference.collectedAtIso || reference.checkedAt || reference.collectedAt || '', observation: reference.observation || '' }
}
