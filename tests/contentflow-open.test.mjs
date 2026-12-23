import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import { createUnifiedContent, CONTENTFLOW_ORIGIN } from '../server/unifiedContent.js'
import { seal } from '../server/integrationStore.js'

test('로그인 없이 열기: 작성 권한 팀원에게만 1회용 입장 주소를 주고, 경로와 응답을 검증한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 8).toString('base64') }, code = 'cfu_' + 'd'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { url: '/unified/enter?ticket=cft_' + 'e'.repeat(43) } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const open = path => fetch(base + '/unified/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, path }) })
  try {
    assert.equal((await open('/guardian/')).status, 403); assert.equal(calls.length, 0)
    role = 'Marketer'
    for (const bad of ['https://evil.example/', '//evil.example', '/a/../admin', 'guardian', '/x y']) assert.equal((await open(bad)).status, 422, bad)
    assert.equal(calls.length, 0)
    const ok = await open('/posts/?brand_id=3')
    assert.equal(ok.status, 200); assert.equal((await ok.json()).data.url, CONTENTFLOW_ORIGIN + '/unified/enter?ticket=cft_' + 'e'.repeat(43))
    assert.equal(calls[0].url, CONTENTFLOW_ORIGIN + '/unified/bridge/session-ticket'); assert.deepEqual(JSON.parse(calls[0].options.body), { path: '/posts/?brand_id=3' })
    // A forged or unexpected address from the other side is never handed to the browser.
    reply = { status: 200, body: { url: 'https://evil.example/unified/enter?ticket=cft_' + 'e'.repeat(43) } }
    assert.equal((await open('/guardian/')).status, 502)
    reply = { status: 403, body: {} }
    assert.equal((await open('/guardian/')).status, 403)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})
