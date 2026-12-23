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

test('NUM-3: 캠페인 A에 올린 행은 캠페인 B 리포트에 들어가지 않는다', async () => {
  const { reportRowsForBrand, reportRowsForCampaign, stampReportScope } = await import('../src/externalReportParsing.js')
  const a = stampReportScope([{ id: 1, payload: { views: 100 } }, { id: 2, payload: { views: 50 } }], { brandId: 'b1', campaignId: 10 })
  const b = stampReportScope([{ id: 3, payload: { views: 7 } }], { brandId: 'b2', campaignId: 20 })
  const unowned = [{ id: 4, payload: { views: 9999 } }]
  const all = [...a, ...b, ...unowned]
  assert.deepEqual(reportRowsForCampaign(all, 10).map(row => row.id), [1, 2])
  assert.deepEqual(reportRowsForCampaign(all, '20').map(row => row.id), [3])
  assert.deepEqual(reportRowsForCampaign(all, 30), [])
  assert.deepEqual(reportRowsForCampaign(all, undefined), [])
  assert.deepEqual(reportRowsForBrand(all, 'b1').map(row => row.id), [1, 2])
  // Uploading with no campaign open keeps the brand but joins no campaign report.
  const brandOnly = stampReportScope([{ id: 5 }], { brandId: 'b1' })
  assert.equal(brandOnly[0].campaignId, null)
  assert.deepEqual(reportRowsForCampaign(brandOnly, null), [])
  // A row already stamped keeps its owner.
  assert.equal(stampReportScope(a, { brandId: 'x', campaignId: 99 })[0].campaignId, 10)
})

test('NUM-3: 업로드 행은 브랜드 범위로 저장되고, 소유 표시 없는 행은 모든 브랜드에 퍼지지 않는다', async () => {
  const { readFileSync } = await import('node:fs')
  const { BRAND_SCOPED_ARRAY_KEYS, OWNER_REQUIRED_KEYS } = await import('../shared/brandWorkspaceSnapshots.js')
  assert.ok(BRAND_SCOPED_ARRAY_KEYS.includes('externalReportRows'))
  assert.ok(OWNER_REQUIRED_KEYS.has('externalReportRows'))
  const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.match(source, /reportRowsForCampaign\(externalReportRows, selectedCampaign\?\.id\)/)
  assert.equal((source.match(/stampReportScope\(/g) || []).length, 3)
  assert.match(source, /!OWNER_REQUIRED_KEYS\.has\(key\) \|\| hasOwner\(item\)/)
})

test('NUM-6: 대량 업로드 구간에 깨진 한글 문구가 남아 있지 않다', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const region = source.slice(source.indexOf('const handleTrackingBulkUpload ='), source.indexOf('const downloadCreatorGroupBulkTemplate ='))
    + source.slice(source.indexOf('const handleCreatorGroupBulkUpload ='), source.indexOf('const handleCreatorGroupBulkUpload =') + 12000)
  assert.ok(region.length > 5000)
  assert.ok(!/'[^'\n]*\?\?\?[^'\n]*'/.test(region))
  assert.ok(!/'\?\? /.test(region))
})

test('리포트 업로드는 반영할 캠페인을 고르지 않으면 거부된다', async () => {
  const { resolveReportUploadTarget } = await import('../src/externalReportParsing.js')
  const campaigns = [{ id: 10, name: 'A', brandId: 'b1' }, { id: 20, name: 'B', brandId: 'b2' }, { id: 30, name: 'C' }]
  assert.equal(resolveReportUploadTarget(campaigns, '').ok, false)
  assert.equal(resolveReportUploadTarget(campaigns, 'missing').ok, false)
  assert.equal(resolveReportUploadTarget(campaigns, '30').ok, false)
  // The select hands back a string id; the brand comes from the campaign, not from the open screen.
  assert.deepEqual(resolveReportUploadTarget(campaigns, '20').scope, { brandId: 'b2', campaignId: 20 })
})

test('추적 대량등록 행은 지정한 캠페인으로만 가고, 맞는 캠페인이 없으면 추측하지 않는다', async () => {
  const { resolveTrackingRowCampaign } = await import('../src/externalReportParsing.js')
  const campaigns = [{ id: 1, name: '봄 런칭', brandId: 'b1' }, { id: 2, name: '여름', brandId: 'b1' }, { id: 3, name: '봄 런칭', brandId: 'b2' }]
  assert.equal(resolveTrackingRowCampaign(campaigns, { brandId: 'b1', campaignName: '여름', selectedCampaignId: 1 }).id, 2)
  assert.equal(resolveTrackingRowCampaign(campaigns, { brandId: 'b1', campaignName: '', selectedCampaignId: 1 }).id, 1)
  // Same name under another brand is not picked up.
  assert.equal(resolveTrackingRowCampaign(campaigns, { brandId: 'b2', campaignName: '봄 런칭' }).id, 3)
  // Unknown name, or nothing selected: no campaign, rather than the first one in the list.
  assert.equal(resolveTrackingRowCampaign(campaigns, { brandId: 'b1', campaignName: '가을', selectedCampaignId: 1 }), null)
  assert.equal(resolveTrackingRowCampaign(campaigns, { brandId: 'b1' }), null)
  assert.equal(resolveTrackingRowCampaign(campaigns, { brandId: 'b1', selectedCampaignId: 3 }), null)
})

test('데이터룸 업로드 버튼은 캠페인 선택 전에는 비활성이고 서버 없이도 선택값으로만 저장한다', async () => {
  const { readFileSync } = await import('node:fs')
  const room = readFileSync(new URL('../src/AdminDataRoom.jsx', import.meta.url), 'utf8')
  assert.match(room, /disabled=\{!importCampaignId\} onChange=\{onImportExternalReport\}/)
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const handler = app.slice(app.indexOf('const handleExternalReportImport ='), app.indexOf('const handleTrackingBulkUpload ='))
  assert.ok(handler.indexOf('resolveReportUploadTarget(campaigns, dataRoomImportCampaignId)') < handler.indexOf('readExternalReportWorkbook('))
  assert.match(handler, /stampReportScope\(normalizeImportedExternalRows\([^)]*\), target\.scope\)/)
  assert.ok(!app.includes('currentCampaigns[0]'))
})

test('채널 링크만 있는 시트에서 같은 크리에이터의 여러 영상이 한 줄로 합쳐지지 않는다', async () => {
  const { dedupeExternalReportRows, getPayloadValue } = await import('../src/externalReportParsing.js')
  const pick = { urlOf: (p) => getPayloadValue(p, ['video url', 'url', 'channel url']), creatorOf: (p) => p.Creator, titleOf: (p) => p.Title }
  const channel = 'https://youtube.com/@a'
  const rows = [
    { payload: { 'Channel URL': channel, Creator: 'A', Title: '1편' }, importedAt: '2026-01-01' },
    { payload: { 'Channel URL': channel, Creator: 'A', Title: '2편' }, importedAt: '2026-01-01' },
    { payload: { 'Channel URL': channel, Creator: 'A', Title: '1편' }, importedAt: '2026-01-02' },
    { payload: { Creator: 'B' } }, { payload: { Creator: 'B' } },
  ]
  // Two videos stay two rows, the re-upload of the first replaces it, and title-less rows are never merged.
  assert.equal(dedupeExternalReportRows(rows, pick).length, 4)
  // With both links present the video link is the one used.
  assert.equal(getPayloadValue({ 'Channel URL': channel, 'Video URL': 'https://youtu.be/x' }, ['video url', 'url', 'channel url']), 'https://youtu.be/x')
})

test('단수형 헤더와 Permalink, B 단위를 읽는다', async () => {
  const { getPayloadValue, parseMetricNumber } = await import('../src/externalReportParsing.js')
  assert.equal(getPayloadValue({ 'Total View': 10 }, ['views']), 10)
  assert.equal(getPayloadValue({ 'Like count': 3 }, ['likes']), 3)
  assert.equal(getPayloadValue({ Followers: 9 }, ['er']), undefined)
  assert.equal(parseMetricNumber('2.3B'), 2.3e9)
  const { readFileSync } = await import('node:fs')
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.match(app, /'permalink',/)
  // The ER header is judged as a column, so Excel percent cells (0.045) become 4.5.
  assert.match(app, /const RATE_ALIASES = \['er', /)
})
