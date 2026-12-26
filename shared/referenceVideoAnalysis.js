import { referenceKey } from './referenceCollection.js'

export const VIDEO_ANALYSIS_VERSION = 'reference-video.v1'
export function analyzedReference(reference) {
  const a = reference?.videoAnalysis
  return Boolean(a?.schema === VIDEO_ANALYSIS_VERSION && a.status === 'analyzed' && a.receiptId && a.referenceKey === referenceKey(reference?.url) && Array.isArray(a.segments) && a.segments.length >= 2)
}
export function referenceAnalysisText(reference, role = reference?.role || '') {
  if (!analyzedReference(reference)) return ''
  const a = reference.videoAnalysis
  return [`${role} 실영상 AI 분석 · 원본 ${reference.url}`, `분석 ${a.analyzedAt} · ${a.model} · ${a.duration}초 · 표본 ${a.fps}fps · 음성 ${a.audioStatus} · 분석 ID ${a.receiptId}`,
    `형식: ${a.form.hook} / ${a.form.composition} / ${a.form.pacing} / ${a.form.editing}`,
    `내용: ${a.content.topic} / ${a.content.problem} / ${a.content.progression} / 입증 ${a.content.proof} / CTA ${a.content.cta}`,
    ...a.segments.map((s, i) => `${role}:S${i + 1} [${s.start}–${s.end}초] 화면 ${s.visual} | 음성 요약 ${s.speech || '없음·불명확'} | 화면 글자 ${s.onScreenText || '없음·불명확'} | 소리 ${s.audio || '없음·불명확'} | 전환 ${s.transition}`),
    `분석 한계: ${a.limitations.join(' / ')}. AI 표본 분석이며 성과의 원인·제품 효능을 검증한 자료가 아닙니다.`].join('\n')
}
export function analysisEvidenceKeys(input) {
  return (input?.references || []).flatMap(r => analyzedReference(r) ? r.videoAnalysis.segments.map((_, i) => `${r.role}:S${i + 1}`) : [])
}
export function provenReferenceApplications(plan, input) {
  const known = new Set(analysisEvidenceKeys(input))
  return (Array.isArray(plan?.referenceApplications) ? plan.referenceApplications : []).filter(a =>
    ['A', 'B'].includes(a?.role) && known.has(a.evidenceId) && a.evidenceId.startsWith(a.role + ':') &&
    typeof a.takeaway === 'string' && a.takeaway.trim() && Array.isArray(a.shotIndices) && a.shotIndices.length &&
    a.shotIndices.every(i => Number.isInteger(i) && i >= 0 && i < (plan.timeline?.length || 0)))
}
export function validateReferenceApplications(plan, input) {
  const sources = (input.references || []).filter(analyzedReference)
  if (!sources.length) return
  const known = new Set(analysisEvidenceKeys(input))
  // Drop entries that point at a segment or a cut that does not exist (and out-of-range cut numbers) instead of failing the
  // whole plan; the check below still requires at least one valid entry for every analysed role.
  if (Array.isArray(plan.referenceApplications)) plan.referenceApplications = plan.referenceApplications.map(a => ({ ...a, shotIndices: Array.isArray(a?.shotIndices) ? [...new Set(a.shotIndices.filter(i => Number.isInteger(i) && i >= 0 && i < plan.timeline.length))] : [] })).filter(a => ['A', 'B'].includes(a.role) && known.has(a.evidenceId) && a.evidenceId.startsWith(a.role + ':') && typeof a.takeaway === 'string' && a.takeaway.trim() && a.shotIndices.length)
  if (!Array.isArray(plan.referenceApplications) || sources.some(r => !plan.referenceApplications.some(a => a.role === r.role))) throw Object.assign(Error('실영상 분석 A/B가 조합 기획에 어떻게 적용됐는지 누락되었습니다.'), { status: 422 })
  for (const a of plan.referenceApplications) {
    if (!['A', 'B'].includes(a.role) || !known.has(a.evidenceId) || !a.evidenceId.startsWith(a.role + ':') || typeof a.takeaway !== 'string' || !a.takeaway.trim() || !Array.isArray(a.shotIndices) || !a.shotIndices.length || a.shotIndices.some(i => !Number.isInteger(i) || i < 0 || i >= plan.timeline.length)) throw Object.assign(Error('조합 기획의 원본 시간대 근거 또는 적용 컷이 잘못되었습니다.'), { status: 422 })
  }
}
