import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { applySheet, parseCells, titleFromFile, toCsv } from '../shared/bulkSheet.js'
import { performanceRows } from '../shared/videoPerformance.js'
import { createUnifiedContent } from '../server/unifiedContent.js'
import { seal } from '../server/integrationStore.js'

test('pasted sheet rows find their file, keep line breaks and name what did not match', () => {
  const files = [{ id: 'a', name: '첫 자취.mp4'.normalize('NFD') }, { id: 'b', name: '2.MOV' }], formats = [{ id: 7, name: '1분미만 (문제 → 해결 9단계)' }]
  const pasted = '파일명\t제목\t설명\t틀\n첫 자취\t제목 하나\t"첫 줄\n둘째 ""줄"""\t1분미만\n2.mov\t제목 둘\t\t없는틀\n3.mp4\t셋'
  const result = applySheet(pasted, files, formats)
  assert.deepEqual(result.updates, { a: { title: '제목 하나', caption: '첫 줄\n둘째 "줄"', formatId: 7 }, b: { title: '제목 둘' } })
  assert.deepEqual([result.missing, result.unknownFormats], [['3.mp4'], ['없는틀']])
  assert.deepEqual(applySheet('2\t제목\t설명\t#태그\t\t상황', files, formats).updates, { b: { title: '제목', caption: '설명', hashtags: '#태그', topic: '상황' } })
  assert.deepEqual(parseCells('\n \n'), [])
  assert.equal(titleFromFile('1편_깐풍기.mp4'), '1편 깐풍기')
  assert.equal(toCsv([['=1+1', 'a,"b"', null, 3]]), '\uFEFF\'=1+1,"a,""b""",,3')
})

test('performance rows join channels without turning missing numbers into totals', () => {
  const row = (id, videoKey, views, days, extra = {}) => ({ id, videoKey, title: 't' + id, topic: '', formatId: 1, formatName: 'f', accountName: 'c' + id, platforms: [], publishedAt: `2026-12-0${id}T00:00Z`, ageDays: 9, views, likes: null, comments: 1, days, ...extra })
  const source = [row(1, 'x', 100, { 1: 10, 3: 30, 7: null }), row(2, 'x', 50, { 1: 5, 3: null, 7: null }), row(3, 'y', null, { 1: null, 3: null, 7: null }, { formatId: null })]
  const [merged] = performanceRows(source, { merged: true, sort: 'views' })
  assert.deepEqual([merged.ids, merged.views, merged.likes, merged.comments, merged.days], [[1, 2], 150, null, 2, { 1: 15, 3: null, 7: null }])
  assert.deepEqual(performanceRows(source).map(item => item.ids[0]), [3, 2, 1])
  assert.deepEqual(performanceRows(source, { format: 'none' }).map(item => item.ids[0]), [3])
  assert.equal(performanceRows(source, { sort: 'views' }).at(-1).views, null)
})

async function bridge(role, reply) {
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 4).toString('base64') }, calls = [], app = express()
  const query = { limit: async () => ({ data: [{ id: 1, metadata: { actorId: 'actor', encryptedConnection: seal({ code: 'cf_test' }, env) } }], error: null }) }
  for (const key of ['select', 'eq', 'order']) query[key] = () => query
  app.use(express.json())
  createUnifiedContent({ app, env, workspaceId: 'one', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'actor', role }; next() }, getClient: () => ({ from: () => query }), authorizeBrand: async () => {},
    fetchImpl: async (url, options) => { calls.push({ path: url.split('/unified/bridge/')[1], body: options.body && JSON.parse(options.body) }); return reply || new Response('{"ok":true}', { status: 200 }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(resolve => server.once('listening', resolve))
  const call = (path, body) => fetch(`http://127.0.0.1:${server.address().port}/unified/${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined)
  return { calls, call, close: async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) } }
}
const good = { brandId: 1, items: [{ fileId: 'f1', fileName: '1.mp4', title: '제목', formatId: 3 }], accountIds: [10], mediaType: 'short', spread: 'split', startAt: '2027-02-01T18:00', perDay: 1, minutesBetween: 60, staggerMinutes: 0, ad: 'none' }

test('bulk, format and performance calls are checked here before they reach the production server', async () => {
  const { calls, call, close } = await bridge('Marketer')
  try {
    assert.equal((await call('posts/bulk/plan', good)).status, 200)
    assert.equal(calls[0].path, 'posts/bulk/plan'); assert.equal(calls[0].body.items[0].formatId, 3); assert.equal(calls[0].body.brandId, undefined); assert.equal(calls[0].body.key, undefined); assert.equal(calls[0].body.tiktok.mode, 'draft')
    assert.equal((await call('posts/bulk/create', { ...good, key: 'k' })).status, 200); assert.equal(calls[1].body.key, 'k')
    for (const bad of [{ items: [] }, { startAt: 'now' }, { accountIds: [] }, { perDay: 1.5 }, { ad: '' }, { spread: 'x' }]) assert.equal((await call('posts/bulk/plan', { ...good, ...bad })).status, 422, JSON.stringify(bad))
    assert.equal((await call('posts/bulk/cancel', { brandId: 1, recordId: '1/../2' })).status, 422)
    assert.equal((await call('posts/bulk/files?brandId=1&folder=' + encodeURIComponent('https://drive.google.com/drive/folders/abc?x=1'))).status, 200)
    assert.equal(calls.at(-1).path, 'posts/bulk/files?folder=' + encodeURIComponent('https://drive.google.com/drive/folders/abc?x=1'))
    assert.equal((await call('formats', { brandId: 1, presets: ['pov'] })).status, 200); assert.equal(calls.at(-1).path, 'formats/presets')
    assert.equal((await call('formats', { brandId: 1, formatId: 4, name: '틀', steps: [{ label: 'a', line: 'b' }] })).status, 200); assert.equal(calls.at(-1).path, 'formats/4/update')
    assert.equal((await call('performance/tag', { brandId: 1, postIds: [1], formatId: null })).status, 200); assert.deepEqual(calls.at(-1).body, { postIds: [1], formatId: null })
    const before = calls.length
    assert.equal((await call('performance/tag', { brandId: 1, postIds: ['1'] })).status, 422); assert.equal(calls.length, before)
  } finally { await close() }
})

test('an analyst can read the table but not plan uploads, and the reason of a refusal reaches the screen', async () => {
  const analyst = await bridge('Analyst')
  try { assert.equal((await analyst.call('performance?brandId=1')).status, 200); assert.equal((await analyst.call('posts/bulk/plan', good)).status, 403); assert.equal(analyst.calls.length, 1) } finally { await analyst.close() }
  const changed = await bridge('Marketer', new Response('{"detail":"확인한 뒤로 예약 상황이 바뀌었습니다."}', { status: 409 }))
  try { assert.match((await (await changed.call('posts/bulk/create', good)).json()).message, /바뀌었습니다/) } finally { await changed.close() }
})
