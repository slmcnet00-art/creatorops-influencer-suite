import test from 'node:test'
import assert from 'node:assert/strict'
import { dedupeExternalReportRows, getPayloadValue, parseMetricNumber, parseRatePercent, rateColumnIsFraction } from '../src/externalReportParsing.js'

test('짧은 별칭이 다른 열 이름 안에 걸리지 않는다', () => {
  assert.equal(getPayloadValue({ Followers: 12000 }, ['engagement rate', 'er']), undefined)
  assert.equal(getPayloadValue({ 'Video Title': 'A' }, ['id']), undefined)
  assert.equal(getPayloadValue({ ER: 4.2, Followers: 12000 }, ['engagement rate', 'er']), 4.2)
  // Whole-word and Korean partial matches still work.
  assert.equal(getPayloadValue({ 'Total Views (7d)': 900 }, ['views']), 900)
  assert.equal(getPayloadValue({ '평균참여율(%)': 3.1 }, ['참여율']), 3.1)
  assert.equal(getPayloadValue({ 'Creator name': 'kim', 'Video Title': 'hello' }, ['title', 'name']), 'hello')
  assert.equal(getPayloadValue({ Reviews: 5 }, ['views']), undefined)
})

test('단위는 숫자에 붙은 경우에만 인정한다', () => {
  assert.equal(parseMetricNumber('5 comments'), 5)
  assert.equal(parseMetricNumber('300 KRW'), 300)
  assert.equal(parseMetricNumber('1.2M'), 1200000)
  assert.equal(parseMetricNumber('1.2M views'), 1200000)
  assert.equal(parseMetricNumber('3.5k'), 3500)
  assert.equal(parseMetricNumber('12만'), 120000)
  assert.equal(parseMetricNumber('조회수 1.5억'), 150000000)
  assert.equal(parseMetricNumber('1,234,567'), 1234567)
  assert.equal(parseMetricNumber('5 million'), 5000000)
  assert.equal(parseMetricNumber('n/a'), 0)
  assert.equal(parseMetricNumber('-'), 0)
  assert.equal(parseMetricNumber(42), 42)
})

test('비율 여부는 열 전체로 판단한다', () => {
  assert.equal(rateColumnIsFraction([0.045, 0.031, 0.8]), true)
  assert.equal(rateColumnIsFraction([0.8, 4.5, 3.1]), false)
  assert.equal(rateColumnIsFraction(['0.8%', '0.5%']), false)
  assert.equal(rateColumnIsFraction(['', null]), false)
  assert.equal(parseRatePercent(0.8, false), 0.8)
  assert.ok(Math.abs(parseRatePercent(0.045, true) - 4.5) < 1e-9)
  assert.equal(parseRatePercent('0.8%', true), 0.8)
  assert.equal(parseRatePercent('4.5%', false), 4.5)
  assert.equal(parseRatePercent('', true), 0)
})

test('같은 콘텐츠를 다시 올리면 최신 값 1건만 남는다', () => {
  const accessors = { urlOf: p => p.url, creatorOf: p => p.creator, titleOf: p => p.title }
  const week1 = { rawSourceId: 'R', normalizedType: 'video', sheetName: 's', rowIndex: 2, importedAt: '2026-11-01T00:00:00Z', payload: { url: 'https://x.test/v/1', views: 100 } }
  const other = { rawSourceId: 'R', normalizedType: 'video', sheetName: 's', rowIndex: 3, importedAt: '2026-11-01T00:00:00Z', payload: { url: 'https://x.test/v/2', views: 7 } }
  // Next week's file: same URL, different row position, trailing slash, higher views.
  const week2 = { ...week1, rowIndex: 9, importedAt: '2026-11-08T00:00:00Z', payload: { url: 'https://x.test/v/1/', views: 900 } }
  const result = dedupeExternalReportRows([week1, other, week2], accessors)
  assert.equal(result.length, 2)
  assert.equal(result[0].payload.views, 900)
  assert.equal(result[1].payload.views, 7)
  // No URL: creator + title identifies the content; rows with no identity are all kept.
  const noUrl = [{ importedAt: '2026-11-01T00:00:00Z', payload: { creator: 'kim', title: 't', views: 1 } }, { importedAt: '2026-11-02T00:00:00Z', payload: { creator: 'Kim', title: 'T', views: 2 } }, { payload: { views: 3 } }, { payload: { views: 4 } }]
  const second = dedupeExternalReportRows(noUrl, accessors)
  assert.deepEqual(second.map(row => row.payload.views), [2, 3, 4])
  // The same URL under a different campaign is a different record.
  assert.equal(dedupeExternalReportRows([{ ...week1, campaignId: 1 }, { ...week1, campaignId: 2 }], accessors).length, 2)
})
