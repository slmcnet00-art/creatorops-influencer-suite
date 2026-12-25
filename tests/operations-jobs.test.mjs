import assert from 'node:assert/strict'
import test from 'node:test'
import { aggregateOperationalMetrics, normalizeOperationJobName } from '../server/operationsJobs.js'

test('지원하는 운영 작업만 허용한다', () => {
  assert.equal(normalizeOperationJobName('tracking-refresh'), 'tracking-refresh')
  assert.equal(normalizeOperationJobName('metric-recalculation'), 'metric-recalculation')
  assert.equal(normalizeOperationJobName('youtube-retention'), 'youtube-retention')
  assert.equal(normalizeOperationJobName('unknown-job'), '')
})

test('콘텐츠 스냅샷과 수집 로그에서 운영 지표를 재계산한다', () => {
  const metrics = aggregateOperationalMetrics(
    [
      { id: 1, views: 100, likes: 10, comments: 2, shares: 1 },
      { id: 2, views: 300, likes: 20, comments: 3, shares: 4 },
    ],
    [
      { id: 11, status: 'success' },
      { id: 12, status: 'failed' },
      { id: 13, status: 'success' },
      { id: 14, status: 'partial' },
    ],
  )
  assert.equal(metrics.find((item) => item.metricId === 'MET-SNS-001').value, 400)
  assert.equal(metrics.find((item) => item.metricId === 'MET-SNS-004').value, 5)
  assert.equal(metrics.find((item) => item.metricId === 'MET-OPS-001').value, 50)
  assert.deepEqual(metrics.find((item) => item.metricId === 'MET-OPS-001').valueJson, { success: 2, total: 4 })
})

test('일일 갱신 대상은 오래 갱신되지 않은 순으로 골라 한도를 넘는 게시물도 순환된다', async () => {
  const { selectPostsForRefresh, mapWithConcurrency } = await import('../server/operationsJobs.js')
  const posts = Array.from({ length: 120 }, (_, index) => ({ id: index, ...(index < 100 ? { lastRefreshAttemptAt: new Date(Date.UTC(2026, 10, 25, 0, 0, index)).toISOString() } : {}) }))
  const selected = selectPostsForRefresh(posts, 100).map((post) => post.id)
  assert.equal(selected.length, 100)
  // The 20 never-refreshed posts come first, then the stalest of the rest.
  assert.deepEqual(selected.slice(0, 20), posts.slice(100).map((post) => post.id))
  assert.deepEqual(selected.slice(20, 23), [0, 1, 2])
  assert.ok(!selected.includes(99))

  let active = 0, peak = 0
  const output = await mapWithConcurrency(posts, 5, async (post) => {
    active += 1; peak = Math.max(peak, active)
    await new Promise((resolve) => setTimeout(resolve, 1))
    active -= 1
    return post.id * 2
  })
  assert.equal(peak, 5)
  assert.deepEqual(output.slice(0, 3), [0, 2, 4])
  assert.equal(output.length, 120)
})

test('추적 갱신 API는 50건 초과 요청을 잘라내지 않고 거부한다', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../server/index.js', import.meta.url), 'utf8')
  assert.match(source, /posts\.length > TRACKING_REFRESH_REQUEST_LIMIT\) throw httpError\(400/)
  assert.ok(!/async function refreshTrackedPosts\(posts\) \{\s*const safePosts = posts\.slice\(0, 50\)/.test(source))
})

test('읽을 수 없게 된 게시물이 갱신 순번 앞자리를 계속 차지하지 않는다', async () => {
  const { selectPostsForRefresh } = await import('../server/operationsJobs.js')
  const posts = [
    { id: 'dead', sourceCollectedAtIso: '2026-01-01T00:00:00Z', lastRefreshAttemptAt: '2026-03-10T00:00:00Z' },
    { id: 'healthy', sourceCollectedAtIso: '2026-03-01T00:00:00Z' },
  ]
  assert.deepEqual(selectPostsForRefresh(posts, 1).map((post) => post.id), ['healthy'])
})
