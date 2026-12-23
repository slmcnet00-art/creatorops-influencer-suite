import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyRefreshResults, kstDayKey } from '../src/trackingSchedule.js'
import { campaignWorkbookSheets } from '../src/reportWorkbook.js'

test('일일 갱신의 하루는 한국 시간 자정에 바뀐다', () => {
  assert.equal(kstDayKey(Date.parse('2026-11-25T14:59:59Z')), '2026-11-25')
  assert.equal(kstDayKey(Date.parse('2026-11-25T15:00:00Z')), '2026-11-26')
  assert.equal(kstDayKey(Date.parse('2026-11-25T23:30:00Z')), '2026-11-26')
})

test('갱신 결과는 실제로 보낸 게시물에만 확인 시각을 남긴다', () => {
  const posts = [{ id: 1, lastChecked: 'old', views: 1 }, { id: 2, lastChecked: 'old', views: 2 }, { id: 3, lastChecked: 'old' }]
  const refreshed = new Map([[1, { id: 1, lastRefreshStatus: 'refreshed', views: 50, source: 'YouTube Data API' }], [3, { id: 3, lastRefreshStatus: 'manual_required', message: '수동 확인' }]])
  const result = applyRefreshResults(posts, refreshed, { checkedLabel: 'now', onRefreshed: (post, next) => ({ ...post, views: next.views }) })
  assert.deepEqual(result[0], { id: 1, lastChecked: 'now', views: 50, metricsSource: 'YouTube Data API' })
  assert.equal(result[1], posts[1])
  assert.equal(result[2].lastChecked, 'now')
  assert.equal(result[2].lastRefreshStatus, 'manual_required')
})

test('자동 갱신 실패 시 당일 표시를 풀고, 수동 등록은 등록 시각을 게시일로 저장하지 않는다', () => {
  const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.match(source, /succeeded === false && window\.localStorage\.getItem\(TRACKING_DAILY_REFRESH_KEY\) === today/)
  assert.ok(!source.includes('publishedAt: nowLabel()'))
  assert.ok(!/TRACKING_DAILY_REFRESH_KEY, new Date\(\)\.toISOString\(\)/.test(source))
})

test('NUM-11: 리포트는 ID 타입이 달라도 크리에이터명을 찾고 ISO 게시일을 날짜로 쓴다', () => {
  const sheets = campaignWorkbookSheets({ brand: { name: 'b' }, campaign: { name: 'c' }, creators: [{ id: 7, name: '김크리' }], posts: [{ creatorId: '7', title: 't', publishedAt: '2026-11-20T03:00:00.000Z', url: 'https://youtube.com/watch?v=a' }, { creatorId: 7, title: 'u', publishedAt: '', url: 'https://youtube.com/watch?v=b' }] })
  const flat = JSON.stringify(sheets)
  assert.equal((flat.match(/김크리/g) || []).length, 2)
  assert.match(flat, /"serial"/)
  assert.match(flat, /미기재/)
})
