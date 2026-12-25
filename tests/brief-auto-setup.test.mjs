import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { briefContextHints } from '../src/briefAutoSetup.js'

const PET = /펫|강아지|반려견|켄넬|견체중/

test('스킨케어 브리프에는 펫 키워드와 펫 검색어가 섞이지 않는다', () => {
  const hints = briefContextHints('제품\n수분 세럼\n후킹포인트\n₩29,000 사이즈 비교 리뷰, 30일 환불', '수분 세럼')
  assert.deepEqual(hints.categories, ['뷰티', '리뷰'])
  assert.ok(!PET.test([...hints.keywords, ...hints.discoveryTerms].join(' ')))
  assert.ok(hints.discoveryTerms.includes('수분 세럼'))
  assert.ok(hints.keywords.includes('₩29,000 가격 우위'))
})

test('펫 이동장 브리프는 기존 펫 키워드를 유지한다', () => {
  const hints = briefContextHints('제품\n이동식 켄넬\nIATA 항공 규격, 비행기 좌석 아래, 강아지 분리불안', '이동식 켄넬')
  assert.ok(hints.keywords.includes('반려견 이동장'))
  assert.ok(hints.keywords.includes('IATA 항공 규격'))
  assert.ok(hints.discoveryTerms.includes('펫스타그램'))
})

test('App의 자동 세팅에 업종 고정 문자열이 남아 있지 않다', () => {
  const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const body = source.slice(source.indexOf('function buildAutoBriefSetup'), source.indexOf('function buildCampaignDiscoveryBrief'))
  assert.ok(!/'반려견 이동장'|펫 이동장 리뷰 채널|\.pet\.discovery|'펫스타그램', '펫 채널'/.test(body))
})
