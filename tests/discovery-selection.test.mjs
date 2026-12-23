import test from 'node:test'
import assert from 'node:assert/strict'
import { discoverySelectionKey, matchesDiscoverySelection } from '../src/discoveryIdentity.js'

test('다시 검색한 채널의 임시 ID가 저장된 ID로 합쳐져도 프로필 기준으로 새 상세를 선택한다', () => {
  const incoming = { id: 999, platform: 'YouTube', profileUrl: 'https://www.youtube.com/@Recipe' }
  const stored = { ...incoming, id: 12, averageViews: 300, youtubeRecentMetrics: { sampleCount: 12 } }
  const selection = discoverySelectionKey(incoming)
  assert.equal(matchesDiscoverySelection(stored, selection), true)
  assert.equal(matchesDiscoverySelection({ id: 13, profileUrl: 'https://www.youtube.com/@Other' }, selection), false)
  assert.equal(matchesDiscoverySelection(stored, 12), true)
  assert.equal(matchesDiscoverySelection(stored, 999), false)
})

test('재검색 결과는 담당자가 입력한 연락처·단가·검증 참여율을 지우지 않는다', async () => {
  const { mergeRediscoveredCreator } = await import('../src/discoveryIdentity.js')
  const existing = { id: 7, name: '기존', contactEmail: 'a@brand.kr', preferredContactChannel: 'email', actualPrice: 900000, engagement: 4.2, engagementBasis: '최근 12개', engagementVerified: true, followers: 12000, status: '섭외 중', topics: ['뷰티'] }
  const fresh = { id: 99, name: '새 이름', contactEmail: '', preferredContactChannel: 'dm', actualPrice: null, engagement: 0, engagementBasis: '', engagementVerified: false, followers: 15000, status: '실제 발굴 후보', topics: [], averageViews: 3000 }
  const merged = mergeRediscoveredCreator(existing, fresh)
  assert.equal(merged.id, 7)
  assert.equal(merged.contactEmail, 'a@brand.kr')
  assert.equal(merged.preferredContactChannel, 'email')
  assert.equal(merged.actualPrice, 900000)
  assert.equal(merged.engagement, 4.2)
  assert.equal(merged.engagementVerified, true)
  assert.equal(merged.status, '섭외 중')
  assert.deepEqual(merged.topics, ['뷰티'])
  // Fresh information still updates.
  assert.equal(merged.followers, 15000)
  assert.equal(merged.name, '새 이름')
  assert.equal(merged.averageViews, 3000)
  assert.equal(mergeRediscoveredCreator(null, fresh), fresh)
})
