import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import { seal } from '../server/integrationStore.js'
import { createUnifiedContent, CONTENTFLOW_ORIGIN } from '../server/unifiedContent.js'

test('리포트 요약: 광고주(Client)는 합계만 읽고, 나머지 자체 제작 경로는 계속 거절된다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 102).toString('base64') }, code = 'cfu_' + 'f'.repeat(43), calls = []
  let role = 'Client', allowed = true
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }),
    authorizeBrand: async () => { if (!allowed) throw Object.assign(new Error('현재 브랜드 권한이 필요합니다.'), { status: 403 }); return {} },
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify({ plans: [{ title: '비공개 기획 제목' }], drafts: [{ caption: '비공개 초안' }], plans: [{ id: 1, itemId: 1, sourceKey: 'c1:p1', title: '비공개 기획 제목2' }], posts: [{ id: '5:instagram', sourceKey: 'c1:p1', title: '비공개 게시 제목', status: 'done', platform: 'instagram', url: 'https://www.instagram.com/p/abc/', metrics: { views: 1200, likes: 30 } }, { id: '6:instagram', sourceKey: 'c1:p1', status: 'done', platform: 'instagram', url: 'javascript:alert(1)' }, { id: '7:x', sourceKey: 'c1:p1', status: 'pending', platform: 'x', url: 'https://x.com/a/status/1', scheduledAt: '2027-01-02T03:00:00Z' }, { id: '8:x', sourceKey: 'other:p9', status: 'done', platform: 'x', url: 'https://x.com/other/status/2' }], references: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  try {
    const ok = await fetch(base + '/unified/report-summary?brandId=7&campaignId=c1'), body = await ok.json()
    assert.equal(ok.status, 200)
    assert.deepEqual(Object.keys(body.data).sort(), ['connected', 'links', 'metrics', 'next', 'partial', 'published', 'scheduled'])
    assert.equal(body.data.partial, false)
    assert.deepEqual([body.data.connected, body.data.published, body.data.scheduled, body.data.next], [true, 2, 1, '2027-01-02T03:00:00Z'])
    assert.deepEqual(body.data.links, [{ url: 'https://www.instagram.com/p/abc/', platform: 'instagram', views: 1200, likes: 30, comments: null }])
    assert.deepEqual(Object.keys(body.data.metrics).sort(), ['comments', 'likes', 'views'])
    assert.equal(JSON.stringify(body).includes('비공개'), false)
    assert.equal(calls.at(-1).url, CONTENTFLOW_ORIGIN + '/unified/bridge/workspace?page=1&campaignId=c1')
    assert.equal((await fetch(base + '/unified/report-summary?brandId=7')).status, 422)
    for (const path of ['workspace?brandId=7', 'counts?brandId=7', 'inbox?brandId=7&channel=dm&status=unresolved', 'metricool?brandId=7'])
      assert.equal((await fetch(base + '/unified/' + path)).status, 403, path)
    allowed = false
    assert.equal((await fetch(base + '/unified/report-summary?brandId=8&campaignId=c1')).status, 403)
    allowed = true; role = 'Viewer'
    assert.equal((await fetch(base + '/unified/report-summary?brandId=7&campaignId=c1')).status, 403)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('리포트 요약: 발행 기록이 여러 페이지면 이어 읽고, 한도를 넘으면 일부 집계로 표시한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 102).toString('base64') }, code = 'cfu_' + 'f'.repeat(43), calls = []
  let endless = false
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  const page = n => ({ brandId: 3, campaignId: 'c1', page: 1, plans: [{ id: 1, itemId: 1, sourceKey: 'c1:p1' }], derivatives: [], references: [],
    posts: [{ id: `${n}:instagram`, sourceKey: 'c1:p1', status: 'done', platform: 'instagram', url: `https://www.instagram.com/p/n${n}/`, metrics: { views: 10 } }], nextPostCursor: endless || n < 3 ? `${n}:${n + 1}` : null })
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role: 'Client' }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({}),
    fetchImpl: async url => { calls.push(url); const cursor = new URL(url).searchParams.get('postCursor'); return new Response(JSON.stringify(page(cursor ? Number(cursor.split(':')[1]) : 1)), { status: 200, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  try {
    const whole = (await (await fetch(base + '/unified/report-summary?brandId=7&campaignId=c1')).json()).data
    assert.deepEqual([whole.published, whole.partial, whole.links.length, calls.length], [3, false, 3, 3])
    endless = true; calls.length = 0
    const capped = (await (await fetch(base + '/unified/report-summary?brandId=7&campaignId=c1')).json()).data
    assert.deepEqual([capped.published, capped.partial, calls.length], [6, true, 6])
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})
