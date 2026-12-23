export const REFERENCE_FORMATS = ['레시피·조리 과정형', '비주얼·ASMR형', '비교·실험형', '일상·챌린지형', '리뷰·추천형']
export const COLLECTION_PLATFORMS = ['YouTube', 'Instagram', 'TikTok']
const fail = message => { throw Object.assign(new Error(message), { status: 400 }) }
export function referenceKey(value) {
  try {
    const u = new URL(value)
    if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return ''
    if (['www.youtube.com', 'youtube.com', 'm.youtube.com'].includes(u.hostname)) {
      const id = u.searchParams.get('v') || u.pathname.match(/^\/shorts\/([\w-]+)\/?$/)?.[1]
      return /^[\w-]{11}$/.test(id || '') ? `youtube:${id}` : ''
    }
    if (u.hostname === 'youtu.be' && /^[\w-]{11}$/.test(u.pathname.slice(1))) return `youtube:${u.pathname.slice(1)}`
    if (['www.instagram.com', 'instagram.com', 'm.instagram.com'].includes(u.hostname)) return u.pathname.match(/^\/(?:reel|reels|p)\/([\w-]+)\/?$/)?.[1] ? `instagram:${u.pathname.split('/')[2]}` : ''
    if (['www.tiktok.com', 'tiktok.com'].includes(u.hostname)) return u.pathname.match(/^\/@[\w.]+\/video\/(\d+)\/?$/)?.[1] ? `tiktok:${u.pathname.split('/').at(-1) || u.pathname.split('/').at(-2)}` : ''
  } catch { /* Invalid URLs never become stored evidence. */ }
  return ''
}
export function collectionCriteria(input = {}) {
  const topics = [...new Set((Array.isArray(input.topics) ? input.topics : String(input.topics || '').split(/[,\n]/)).map(s => String(s).trim()).filter(Boolean))]
  const countries = [...new Set(Array.isArray(input.countries) ? input.countries : [])], platforms = [...new Set(Array.isArray(input.platforms) ? input.platforms : [])]
  if (!topics.length || topics.length > 10 || topics.some(t => t.length > 80)) fail('주제는 1~10개, 각 80자 이내로 입력해주세요.')
  if (!countries.length || countries.some(c => !/^[A-Z]{2}$/.test(c)) || countries.length > 10) fail('국가를 1~10개 선택해주세요.')
  if (!platforms.length || platforms.some(p => !COLLECTION_PLATFORMS.includes(p))) fail('플랫폼을 선택해주세요.')
  const target = Number(input.target), minViews = Number(input.minViews)
  if (!Number.isInteger(target) || target < 1 || target > 1000 || !Number.isSafeInteger(minViews) || minViews < 0) fail('플랫폼별 목표는 1~1,000개, 최소 조회수는 0 이상 정수입니다.')
  return { topics, countries, platforms, target, minViews, maxDuration: 180 }
}
export function classifyReference(text = '') {
  const rules = [[2, /비교|실험|시간별|検証|比較|\bvs\b|\btest/i], [3, /도시락|남편|가족|챌린지|弁当|作り置き|family|meal.?prep|challenge/i], [4, /먹방|리뷰|맛집|시식|グルメ|レビュー|review|mukbang|taste/i], [1, /asmr|바삭|소리|치즈.*늘|サクサク|crunch|satisfying/i]]
  return REFERENCE_FORMATS[rules.find(([, re]) => re.test(text))?.[0] ?? 0]
}
export function qualifyReference(raw, criteria, now = Date.now()) {
  const key = referenceKey(raw.url), inferred = key.split(':')[0], platform = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' }[inferred]
  const views = Number(raw.views), duration = Number(raw.duration), stamp = raw.collectedAt || raw.checked || raw.sourceCollectedAtIso
  if (!key || !criteria.platforms.includes(platform) || !criteria.countries.includes(raw.country) || !raw.title || raw.views == null || raw.views === '' || /^(?:login|log in|sign in)\b/i.test(raw.title)) return null
  if (typeof raw.views === 'boolean' || !Number.isFinite(views) || views < criteria.minViews || !Number.isFinite(duration) || duration <= 0 || duration > criteria.maxDuration || !stamp || !Number.isFinite(Date.parse(stamp)) || Date.parse(stamp) > now + 300000) return null
  if (inferred === 'youtube' && now - Date.parse(stamp) >= 30 * 86400000) return null
  // Country and source labels must survive into prompts. A market filter alone is not country evidence.
  if (!raw.countryBasis || !raw.source) return null
  return { ...raw, id: `collection:${key}`, key, platform, mediaType: '영상', views, duration,
    format: REFERENCE_FORMATS.includes(raw.format) ? raw.format : classifyReference(`${raw.title} ${raw.description || ''}`),
    collectedAt: stamp, checkedAt: stamp, sourceCollectedAtIso: stamp,
    classificationStatus: '제목·설명/외부 요약 기반 잠정 분류', referenceKind: 'content' }
}
export function collectionCounts(criteria, records) {
  return Object.fromEntries(criteria.platforms.map(p => [p, records.filter(r => r.platform === p).length]))
}
export function attachCollectionReferences(campaign, selected) {
  if (!campaign?.id || !selected.length) fail('캠페인과 레퍼런스를 선택해주세요.')
  const refs = new Map((campaign.guideReferences || []).map(r => [referenceKey(r.url), r]))
  for (const r of selected) {
    if (!referenceKey(r.url)) fail('원본 링크가 올바르지 않습니다.')
    refs.set(referenceKey(r.url), { ...r, source: `${r.source} · ${r.countryBasis} · ${r.classificationStatus}`, analysis: r.description || '', campaignId: campaign.id })
  }
  if (refs.size > 6) fail('기존 연결을 포함해 최대 6개입니다. 캠페인의 기존 레퍼런스를 정리하거나 선택 개수를 줄여주세요.')
  return { ...campaign, guideReferences: [...refs.values()] }
}
