import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CAMPAIGN_OWNED_KEYS, removeCampaignRecords, removePoolOutreach, tsvCell } from '../src/workspaceCleanup.js'

test('MISC-1: 캠페인 삭제는 그 캠페인을 가리키는 모든 행을 함께 지운다', () => {
  const workspace = { campaigns: [{ id: 1 }, { id: 2 }], brands: [{ id: 'b' }] }
  for (const key of CAMPAIGN_OWNED_KEYS) workspace[key] = [{ id: `${key}-1`, campaignId: 1 }, { id: `${key}-2`, campaignId: '2' }, { id: `${key}-shared` }]
  workspace.quotes.push({ id: 'legacy', campaign_id: 1 })
  // Brand assets remember the campaign that was open when they were made, but are not owned by it.
  const brandAssets = ['contentReferences', 'creatorGroups', 'contentTemplates']
  for (const key of brandAssets) workspace[key] = [{ id: `${key}-1`, campaignId: 1 }]
  const next = removeCampaignRecords(workspace, 1)
  assert.deepEqual(next.campaigns, [{ id: 2 }])
  for (const key of CAMPAIGN_OWNED_KEYS) assert.deepEqual(next[key].map(item => item.id), [`${key}-2`, `${key}-shared`], key)
  for (const key of ['quotes', 'creatorOperations', 'conversionEvents', 'candidatePoolEvidence']) assert.ok(CAMPAIGN_OWNED_KEYS.includes(key), key)
  for (const key of brandAssets) assert.equal(next[key].length, 1, key)
  assert.equal(next.brands, workspace.brands)
})

test('MISC-2: 후보 풀에서 빼도 발송·응답된 섭외 기록은 남는다', () => {
  const outreach = [{ id: 1, creatorId: 'a', campaignId: 1, status: '승인 대기' }, { id: 2, creatorId: 'a', campaignId: 1, status: '발송 완료' }, { id: 3, creatorId: 'a', campaignId: 1, status: '응답' }, { id: 4, creatorId: 'a', campaignId: 9, status: '승인 대기' }, { id: 5, creatorId: 'b', campaignId: 1, status: '승인 대기' }]
  assert.deepEqual(removePoolOutreach(outreach, new Set(['a']), new Set([1])).map(item => item.id), [2, 3, 4, 5])
})

test('MISC-6: 수식으로 해석될 셀은 문자로 고정한다', () => {
  assert.equal(tsvCell('=HYPERLINK("x")'), `'=HYPERLINK("x")`)
  assert.equal(tsvCell('+82-10'), `'+82-10`)
  assert.equal(tsvCell('@handle'), `'@handle`)
  assert.equal(tsvCell('-'), `'-`)
  assert.equal(tsvCell(-5), '-5')
  assert.equal(tsvCell('a\tb\nc'), 'a b c')
  assert.equal(tsvCell(null), '')
})

test('MISC-3·4·5: 모니터링 브랜드 보존, topics 기본값, 지어낸 크리에이터 수 제거', () => {
  const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const filter = source.slice(source.indexOf('function isLowQualitySavedReference('), source.indexOf('function getReferenceBrandName('))
  assert.ok(filter.indexOf("=== 'brand') return false") > 0 && filter.indexOf("=== 'brand') return false") < filter.indexOf('isValidReferenceContentUrl'))
  assert.match(source.slice(source.indexOf('function normalizeCreator('), source.indexOf('function normalizeCreatorAvatar(')), /topics: Array\.isArray\(creator\.topics\)/)
  assert.ok(!/items\.length \* 37/.test(source))
})
