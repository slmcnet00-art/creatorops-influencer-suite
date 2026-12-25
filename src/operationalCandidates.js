import { isPlaceholderEmail, isPlaceholderUrl } from '../shared/placeholderHost.js'
import { reviewCampaignGuides } from '../shared/guideClaimReview.js'
export function isExampleCreator(creator = {}) {
  // Only reserved placeholder domains count; a real handle such as instagram.com/example.studio does not.
  return creator.isDemo === true || isPlaceholderEmail(creator.contactEmail) || isPlaceholderUrl(creator.profileUrl)
}

// A read-only display projection: never erase stored records or other teams' history.
export function operationalCandidateView(workspace) {
  const creators = (workspace.creators ?? []).filter((creator) => !isExampleCreator(creator))
  const ids = new Set(creators.map((creator) => String(creator.id)))
  const keep = (id) => ids.has(String(id))
  const linked = (rows = []) => rows.filter((row) => !row.isDemo && (!row.creatorId || keep(row.creatorId)))
  return {
    ...workspace,
    creators,
    shortlist: (workspace.shortlist ?? []).filter(keep),
    campaigns: (workspace.campaigns ?? []).map((campaign) => ({ ...reviewCampaignGuides(campaign), creatorIds: (campaign.creatorIds ?? []).filter(keep) })),
    creatorGroups: (workspace.creatorGroups ?? []).map((group) => ({ ...group, creatorIds: (group.creatorIds ?? []).filter(keep) })).filter((group) => group.creatorIds.length),
    recommendations: linked(workspace.recommendations),
    outreach: linked(workspace.outreach),
    recruitedPool: linked(workspace.recruitedPool),
    quotes: linked(workspace.quotes),
    fulfillmentRecords: linked(workspace.fulfillmentRecords),
    trackedPosts: linked(workspace.trackedPosts),
    candidatePoolEvidence: linked(workspace.candidatePoolEvidence),
  }
}
