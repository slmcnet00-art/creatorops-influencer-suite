import { outreachIsSent } from './outreachRebuild.js'

// Every collection whose rows belong to one campaign. Influencer groups, references and templates
// are brand assets that merely remember which campaign was open, so they outlive the campaign.
export const CAMPAIGN_OWNED_KEYS = [
  'recommendations', 'outreach', 'recruitedPool', 'fulfillmentRecords', 'trackedPosts', 'utmTrackingLogs',
  'shortLinkClickLogs', 'orderAttributionLogs', 'couponRedemptionLogs', 'quotes', 'creatorOperations',
  'conversionEvents', 'candidatePoolEvidence',
]

const campaignOf = (item) => item?.campaignId ?? item?.campaign_id

// Removes a campaign together with every row that points at it. Rows that carry no campaign id
// are left alone.
export function removeCampaignRecords(workspace = {}, campaignId) {
  const target = String(campaignId)
  const next = { ...workspace, campaigns: (workspace.campaigns ?? []).filter((campaign) => String(campaign.id) !== target) }
  for (const key of CAMPAIGN_OWNED_KEYS) {
    if (!Array.isArray(workspace[key])) continue
    next[key] = workspace[key].filter((item) => {
      const owner = campaignOf(item)
      return owner === undefined || owner === null || owner === '' || String(owner) !== target
    })
  }
  return next
}

// Taking a creator out of the candidate pool drops their unsent drafts only. Messages that were
// sent or answered are the record of a real contact and stay.
export function removePoolOutreach(outreach = [], creatorIds, campaignIds) {
  return outreach.filter((item) => !(creatorIds.has(item.creatorId) && campaignIds.has(item.campaignId) && !outreachIsSent(item)))
}

// Cells starting with = + - @ are treated as formulas when pasted into a spreadsheet.
export function tsvCell(cell) {
  const text = String(cell ?? '').replaceAll('\t', ' ').replaceAll('\r', ' ').replaceAll('\n', ' ')
  if (typeof cell === 'number') return text
  return /^[=+\-@]/.test(text) ? `'${text}` : text
}
