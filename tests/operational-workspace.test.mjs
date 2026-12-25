import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { stripSeedRecords } from '../src/operationalWorkspace.js'

const seed = {
  brandNames: new Set(['샘플 브랜드', '샘플 브랜드2']),
  emptyBrief: { brandName: '' },
  ids: { campaigns: new Set([101]), creators: new Set([1, 2]), outreach: new Set([501]), activities: new Set([9001]) },
}

test('연결된 워크스페이스에서는 내장 샘플 레코드가 모두 빠진다', () => {
  const result = stripSeedRecords({
    brands: [{ id: 1, name: '샘플 브랜드', brief: {} }],
    activeBrandId: 1,
    campaigns: [{ id: 101, brandId: 1 }],
    creators: [{ id: 1 }, { id: 2 }],
    shortlist: [1, 2],
    outreach: [{ id: 501, creatorId: 1, campaignId: 101 }],
    recommendations: [{ id: 'r', creatorId: 1, campaignId: 101 }],
    activities: [{ id: 9001 }],
  }, seed)
  for (const key of ['brands', 'campaigns', 'creators', 'shortlist', 'outreach', 'recommendations', 'activities', 'trackedPosts']) {
    assert.deepEqual(result[key], [], key)
  }
  assert.equal(result.activeBrandId, null)
  assert.deepEqual(result.brandBrief, { brandName: '' })
})

test('운영자가 만든 데이터는 메모에 "데모"가 들어 있어도 유지된다', () => {
  const real = {
    brands: [{ id: 'b', name: '우리 브랜드', brief: { brandName: '우리 브랜드' } }, { id: 1, name: '샘플 브랜드', brief: {} }],
    activeBrandId: 1,
    campaigns: [{ id: 7, brandId: 'b' }, { id: 8, brandId: 1 }, { id: 101, brandId: 1 }],
    creators: [{ id: 900, memo: '데모 영상 요청함' }, { id: 1 }],
    shortlist: [900, 1],
    outreach: [{ id: 5, creatorId: 900, campaignId: 7 }, { id: 6, creatorId: 1, campaignId: 7 }],
  }
  const result = stripSeedRecords(real, seed)
  // A sample-named brand with a real campaign under it stays; it is the operator's now.
  assert.deepEqual(result.brands.map((brand) => brand.id), ['b', 1])
  assert.deepEqual(result.campaigns.map((campaign) => campaign.id), [7, 8])
  assert.deepEqual(result.creators.map((creator) => creator.id), [900])
  assert.deepEqual(result.shortlist, [900])
  // Records pointing at a removed sample creator go with it.
  assert.deepEqual(result.outreach.map((item) => item.id), [5])
  assert.equal(result.activeBrandId, 1)
})

test('앱은 DB 연결 시 불러온 데이터에서 샘플을 걸러내고 데모 전용 버튼을 숨긴다', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.match(app, /const OPERATIONAL_START = getBackendConfig\(\)\.hasSupabase/)
  assert.ok(!/setWorkspace\(normalizeWorkspace\(/.test(app))
  assert.match(app, /\{!OPERATIONAL_START && <button[^>]*>\s*[^<]*\s*<\/button>\}|\{!OPERATIONAL_START && <button/)
  assert.match(app, /OPERATIONAL_START \? noBrandPlaceholder : defaultBrands\[0\]/)
})
