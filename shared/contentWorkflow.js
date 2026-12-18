// Persist reference choices on the campaign, independently of the studio's lifetime.
export function selectCampaignReference(campaign, reference, role, brief = {}) {
  if (!campaign || !['A', 'B'].includes(role) || !reference?.url) throw new Error('캠페인과 A/B 원본 자료를 선택해주세요.')
  const current = campaign.shortformDraft || {}
  const selected = { ...reference, role }
  const references = { ...(Array.isArray(current.references) ? Object.fromEntries(current.references.map(r => [r.role, r])) : current.references), [role]: selected }
  const others = (campaign.guideReferences || []).filter(r => r.role !== role && r.url !== reference.url)
  const previous = campaign.shortformPlans?.find(p => p.id===campaign.shortformSelectedPlanId)?.input?.references?.find(r => r.role===role)
  return { ...campaign, ...(previous && previous.url!==reference.url ? {shortformSelectedPlanId:null,shortformGuideConstraints:null,shortformCreativeDraftText:'',workflowStatus:'references_changed'} : {}), shortformDraft: { goal: 'exposure', duration: 30, structures: ['문제해결형'], hooks: ['상식 파괴'], allowUnverified: false, requireVideoAnalysis: false, ...current,
    brand: { industry: (brief.categories || []).join(', '), product: campaign.product || brief.product || '', target: campaign.targetPersona || brief.persona || '', difference: campaign.oneMessage || brief.differentiator || '', cta: brief.cta || '', proof: '', confirmedHook: '', mustKeep: '', ...current.brand }, references },
    guideReferences: [...others, selected], referenceSelectionUpdatedAt: new Date().toISOString() }
}

export function attachDocumentReference(campaign, reference) {
  if (!campaign?.id || !reference?.url || !['article', 'image', 'carousel'].includes(reference.contentType)) throw new Error('캠페인과 글·이미지 레퍼런스를 확인해주세요.')
  const references = [...(campaign.guideReferences || []).filter(r => r.url !== reference.url), { ...reference, campaignId: campaign.id }]
  if (references.length > 6) throw new Error('캠페인 레퍼런스는 최대 6개입니다. 기존 연결을 정리해주세요.')
  return { ...campaign, guideReferences: references, referenceSelectionUpdatedAt: new Date().toISOString() }
}

export function uniqueWorkflowReferences(campaign, remote = []) {
  const rows = new Map()
  for (const [from, refs] of [['캠페인', campaign?.guideReferences || []], ['자체 제작 라이브러리', remote]]) {
    for (const r of refs) { if (!r.url) continue; if (!rows.has(r.url)) rows.set(r.url, { ...r, from }); }
  }
  return [...rows.values()]
}
