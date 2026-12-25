// Numeric IDs are required by existing campaign/fulfillment selectors. Unlike
// Date.now()+random(1000), this allocator cannot collide in a search batch.
export function createDiscoveryIdFactory(now = Date.now) {
  let last = 0
  return () => { last = Math.max(now() * 1000, last + 1); return last }
}
export const nextDiscoveryId = createDiscoveryIdFactory()

// A result may be merged into an existing numeric ID after React runs the updater.
// Select by its stable profile instead of mutating a local ID inside that updater.
export function discoverySelectionKey(creator) {
  return creator.profileUrl ? `profile:${String(creator.profileUrl).toLowerCase()}` : creator.id
}
export function matchesDiscoverySelection(creator, selection) {
  return creator.id === selection || discoverySelectionKey(creator) === selection
}

// Fields an operator enters or confirms by hand. A repeat search must never replace them.
const OPERATOR_FIELDS = ['contactEmail', 'businessEmail', 'publicEmail', 'email', 'preferredContactChannel', 'actualPrice', 'rateSource', 'memo', 'notes', 'status']
const VERIFIED_ENGAGEMENT_FIELDS = ['engagement', 'engagementBasis', 'engagementVerified']
const isEmptyValue = (value) => value == null || value === '' || value === 0 || value === false || (Array.isArray(value) && value.length === 0)

// Merges a fresh search result into the creator already saved for the same profile. Fresh
// values win only where they carry information; blanks and defaults keep what was stored.
export function mergeRediscoveredCreator(existing, fresh) {
  if (!existing) return fresh
  const merged = { ...existing }
  for (const [key, value] of Object.entries(fresh)) {
    if (!isEmptyValue(value) || isEmptyValue(existing[key])) merged[key] = value
  }
  for (const key of OPERATOR_FIELDS) if (!isEmptyValue(existing[key])) merged[key] = existing[key]
  if (existing.engagementVerified && !fresh.engagementVerified) {
    for (const key of VERIFIED_ENGAGEMENT_FIELDS) merged[key] = existing[key]
  }
  merged.id = existing.id
  return merged
}
