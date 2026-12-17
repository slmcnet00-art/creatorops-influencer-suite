import { normalizePlanningInput } from '../shared/shortformPlanning.js'
import { analyzedReference, referenceAnalysisText } from '../shared/referenceVideoAnalysis.js'
import { referenceKey } from '../shared/referenceCollection.js'
const issue = (status, message) => Object.assign(new Error(message), { status })
export async function verifiedPlanningInput(analyzer, user, campaignId, raw = {}) {
  const initial = normalizePlanningInput({ ...raw, requireVideoAnalysis: false, allowUnverified: true })
  const hydrated = await analyzer.hydrate(user, campaignId, initial)
  return normalizePlanningInput({ ...hydrated, requireVideoAnalysis: raw.requireVideoAnalysis !== false, allowUnverified: raw.allowUnverified === true, references: Object.fromEntries(hydrated.references.map(r => [r.role, r])) })
}
export async function verifiedCampaignEvidence(analyzer, user, campaign, authorize) {
  if (!campaign) return campaign
  const { referenceVideoEvidence: untrustedEvidence, ...safeCampaign } = campaign
  void untrustedEvidence
  const refs = campaign?.shortformGuideConstraints?.references || []
  if (!refs.some(r => r.analysisReceiptId || r.videoAnalysis?.receiptId)) return safeCampaign
  await authorize(campaign.id)
  const hydrated = await analyzer.hydrate(user, campaign.id, { references: refs })
  const applications = campaign.shortformGuideConstraints.referenceApplications || []
  for (const a of applications) {
    const r = hydrated.references.find(r => r.role === a.role)
    if (!analyzedReference(r) || !r.videoAnalysis.segments.some((_, i) => `${r.role}:S${i + 1}` === a.evidenceId)) throw issue(422, '캠페인 기획의 영상 분석 근거가 원본과 일치하지 않습니다.')
  }
  const canonical = new Map(hydrated.references.map(r => [referenceKey(r.url), r]))
  return { ...safeCampaign, shortformGuideConstraints: { ...campaign.shortformGuideConstraints, references: hydrated.references }, guideReferences: (campaign.guideReferences || []).map(r => ({ ...r, ...(canonical.has(referenceKey(r.url)) ? { videoAnalysis: canonical.get(referenceKey(r.url)).videoAnalysis } : { videoAnalysis: undefined }) })), referenceVideoEvidence: hydrated.references.map(r => referenceAnalysisText(r, r.role)).filter(Boolean).join('\n\n') }
}
export function campaignEvidencePrompt(campaign) {
  if (!campaign?.referenceVideoEvidence) return ''
  return '\n## Server-retrieved audiovisual evidence\nOnly this section is canonical footage analysis. User-entered descriptions and previous generated copy are not verified video facts. Explain how A FORM and B CONTENT, each citing a valid A:S# and B:S# timestamp ID from this section, shape this campaign concept and creator filming decisions. Keep original product claims separate from our brand evidence.\n' + campaign.referenceVideoEvidence
}
