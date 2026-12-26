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
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify({ plans: [{ title: '비공개 기획 제목' }], drafts: [{ caption: '비공개 초안' }], posts: [], references: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  try {
    const ok = await fetch(base + '/unified/report-summary?brandId=7&campaignId=c1'), body = await ok.json()
    assert.equal(ok.status, 200)
    assert.deepEqual(Object.keys(body.data).sort(), ['connected', 'metrics', 'next', 'published', 'scheduled'])
    assert.deepEqual([body.data.connected, body.data.published, body.data.scheduled, body.data.next], [true, 0, 0, null])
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
