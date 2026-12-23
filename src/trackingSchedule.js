// The automatic content refresh runs once per Korean calendar day.
const KST_OFFSET_MS = 9 * 60 * 60 * 1000

export function kstDayKey(now = Date.now()) {
  return new Date(Number(now) + KST_OFFSET_MS).toISOString().slice(0, 10)
}

// Applies refresh results only to the posts that were actually sent. Posts of other campaigns
// keep their own "last checked" time.
export function applyRefreshResults(posts = [], refreshedById, { checkedLabel, onRefreshed }) {
  return posts.map((post) => {
    const next = refreshedById.get(post.id)
    if (!next) return post
    if (next.lastRefreshStatus !== 'refreshed') {
      return {
        ...post,
        ...(next.thumbnailUrl ? { thumbnailUrl: next.thumbnailUrl, thumbnailCollectedAt: next.thumbnailCollectedAt, thumbnailSource: next.thumbnailSource } : {}),
        lastRefreshStatus: next.lastRefreshStatus || post.lastRefreshStatus,
        metricsSource: next.message || post.metricsSource || '수동 확인 필요',
        lastChecked: checkedLabel,
      }
    }
    return { ...onRefreshed(post, next), metricsSource: next.source || '공식 API 갱신', lastChecked: checkedLabel }
  })
}
