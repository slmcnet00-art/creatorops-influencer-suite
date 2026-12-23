import { referenceKey } from '../shared/referenceCollection.js'

export function uniqueSocialReferences(items) {
  const seen = new Set()
  return items.filter(item => {
    const key = referenceKey(item.url)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export async function collectBravePages({ queries, maxResults, rawResultLimit, requestPage }) {
  const items = []
  for (const query of queries) {
    for (let page = 0; page < Math.min(10, Math.ceil(maxResults / 20)) && items.length < rawResultLimit; page++) {
      const payload = await requestPage(query, page)
      const found = payload.web?.results || []
      items.push(...found)
      if (payload.query?.more_results_available === false || (!payload.query?.more_results_available && found.length < 20)) break
    }
  }
  return items
}

export async function enrichPublicSocialReferences(items, fetchMetadata, { max = 24, deadlineMs = 12000, now = Date.now } = {}) {
  const deadline = now() + deadlineMs
  const result = [...items]
  let cursor = 0
  async function worker() {
    while (cursor < Math.min(max, items.length) && now() < deadline) {
      const index = cursor++
      const item = items[index]
      try {
        const data = await fetchMetadata(item.url, AbortSignal.timeout(Math.max(1, deadline - now())))
        const { views, likes, comments, shares, duration, country, countryBasis, description, thumbnail, followers } = data
        result[index] = { ...item, views, likes, comments, shares, duration, accountFollowers:followers ?? null, ...(country && countryBasis ? {country, countryBasis, countryConfidence:'source-region'} : {}),
          ...(description ? {description,analysis:description} : {}), ...(typeof thumbnail === 'string' && thumbnail.startsWith('https://') ? {thumbnailUrl:thumbnail} : {}), source:'공개 원본 게시물 구조 데이터', collectedAt:new Date(now()).toISOString(), mediaType:'영상', confidence:85 }
      } catch { /* Keep the search candidate with its original, unverified metadata. */ }
    }
  }
  await Promise.all(Array.from({length:6}, worker))
  return result
}
