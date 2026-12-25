import test from 'node:test'
import assert from 'node:assert/strict'
import { hasTrackingDestination, trackingLogTimestamp, invalidatePlaceholderTrackingLogs } from '../src/trackingDestination.js'

test('주소 미입력과 예시 주소로 추적 링크를 발급하지 않는다', () => {
  assert.equal(hasTrackingDestination(), false)
  assert.equal(hasTrackingDestination({ destination: 'https://brand.example/landing' }), false)
  assert.equal(hasTrackingDestination({ destination: 'https://www.brand.example/path' }), false)
  assert.equal(hasTrackingDestination({ destination: 'javascript:alert(1)' }), false)
  assert.equal(hasTrackingDestination({ destination: 'https://brand.com/app' }), true)
})

test('표시용 날짜는 최신 ISO 비활성 기록을 가리지 않으며 현재 캠페인 예시 링크만 비활성화한다', () => {
  assert.equal(trackingLogTimestamp({ createdAt: '11월 4일 오후 5:00' }), 0)
  assert.ok(trackingLogTimestamp({ updatedAt: '2026-11-04T09:00:00Z' }) > 0)
  const rows = [{ campaignId: 1, destination: 'https://brand.example/landing', status: 'active' }, { campaignId: 2, destination: 'https://brand.example/landing', status: 'active' }, { campaignId: 1, destination: 'https://brand.com/app', status: 'active' }]
  const next = invalidatePlaceholderTrackingLogs(rows, 1, '2026-11-04T09:00:00Z')
  assert.equal(next[0].status, 'inactive')
  assert.equal(next[1], rows[1])
  assert.equal(next[2], rows[2])
  assert.equal(rows[0].status, 'active')
})

test('NUM-14: 예시 판별은 예약 도메인 호스트로만 한다', async () => {
  const { isExampleCreator } = await import('../src/operationalCandidates.js')
  const { hasTrackingDestination, invalidatePlaceholderTrackingLogs } = await import('../src/trackingDestination.js')
  // Real creators whose handle or domain merely contains the word.
  assert.equal(isExampleCreator({ profileUrl: 'https://instagram.com/example.studio' }), false)
  assert.equal(isExampleCreator({ profileUrl: 'https://instagram.com/example' }), false)
  assert.equal(isExampleCreator({ contactEmail: 'hello@example.co.kr' }), false)
  assert.equal(isExampleCreator({ contactEmail: 'a@example.com' }), true)
  assert.equal(isExampleCreator({ profileUrl: 'https://creator.example/p' }), true)
  assert.equal(isExampleCreator({ isDemo: true }), true)
  // Placeholder destinations with a query string or port are still placeholders.
  assert.equal(hasTrackingDestination({ destination: 'https://brand.example?utm=1' }), false)
  assert.equal(hasTrackingDestination({ destination: 'https://shop.example.com/p' }), false)
  assert.equal(hasTrackingDestination({ destination: 'https://brand.co.kr/p' }), true)
  const logs = invalidatePlaceholderTrackingLogs([{ campaignId: 1, destination: 'https://brand.example?utm=1' }, { campaignId: 1, destination: 'https://brand.example:8443/p' }, { campaignId: 1, destination: 'https://brand.co.kr/example' }], 1, 'now')
  assert.deepEqual(logs.map(log => log.status), ['inactive', 'inactive', undefined])
})
