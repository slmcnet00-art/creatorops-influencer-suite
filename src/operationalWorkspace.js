// A workspace connected to the team database must never contain the built-in sample records.
// Only records that are provably samples are removed: flagged ones, and ones whose id (or, for
// brands, name) is one of the shipped samples. Free-text markers are deliberately not used here,
// because this result is saved back to the shared database.

const sameId = (a, b) => String(a) === String(b)

function isSeed(record, ids) {
  if (!record) return true
  if (record.isDemo) return true
  return ids ? [...ids].some((id) => sameId(id, record.id)) : false
}

export function stripSeedRecords(workspace = {}, seed = {}) {
  const ids = seed.ids || {}
  const keep = (key) => (Array.isArray(workspace[key]) ? workspace[key].filter((record) => !isSeed(record, ids[key])) : [])

  const campaigns = keep('campaigns')
  const usedBrandIds = campaigns.map((campaign) => campaign.brandId)
  // A sample-named brand that real campaigns already hang off is the operator's brand now.
  const brands = (workspace.brands || []).filter(
    (brand) => !seed.brandNames?.has(brand.name) || usedBrandIds.some((id) => sameId(id, brand.id)),
  )
  const creators = keep('creators')
  const hasCreator = (id) => creators.some((creator) => sameId(creator.id, id))
  const hasCampaign = (id) => campaigns.some((campaign) => sameId(campaign.id, id))
  const linked = (key) => keep(key).filter(
    (record) => (record.creatorId == null || hasCreator(record.creatorId)) && (record.campaignId == null || hasCampaign(record.campaignId)),
  )
  const activeBrandId = brands.some((brand) => sameId(brand.id, workspace.activeBrandId))
    ? workspace.activeBrandId
    : brands[0]?.id ?? null

  return {
    ...workspace,
    brands,
    activeBrandId,
    brandBrief: brands.find((brand) => sameId(brand.id, activeBrandId))?.brief ?? seed.emptyBrief ?? {},
    campaigns,
    creators,
    shortlist: (workspace.shortlist || []).filter(hasCreator),
    recommendations: linked('recommendations'),
    outreach: linked('outreach'),
    recruitedPool: linked('recruitedPool'),
    quotes: linked('quotes'),
    fulfillmentRecords: linked('fulfillmentRecords'),
    trackedPosts: linked('trackedPosts'),
    creatorGroups: keep('creatorGroups'),
    activities: keep('activities'),
  }
}

export const NO_BRAND_ID = '__no_brand__'
