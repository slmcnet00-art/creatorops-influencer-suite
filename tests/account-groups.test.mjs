import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { createUnifiedContent } from '../server/unifiedContent.js'
import { seal } from '../server/integrationStore.js'

test('account groups and group scheduling are forwarded to the production server with checked input', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 8).toString('base64') }, code = 'cfu_' + 'd'.repeat(43), calls = []
  let role = 'Marketer'
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url: String(url), body: options?.body ? JSON.parse(options.body) : null }); return new Response(JSON.stringify({ groups: [], post: { status: 'pending' }, posts: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const last = () => calls[calls.length - 1]
  try {
    assert.equal((await post('/unified/accounts/groups', { name: '묶음', accountIds: [] })).status, 422)
    assert.equal((await post('/unified/accounts/groups', { name: ' ', accountIds: [1] })).status, 422)
    assert.equal((await post('/unified/accounts/groups', { name: '묶음', accountIds: [1, 2] })).status, 200)
    assert.match(last().url, /\/accounts\/groups$/); assert.deepEqual(last().body, { name: '묶음', accountIds: [1, 2] })
    assert.equal((await post('/unified/accounts/groups', { groupId: 5, name: '새 이름', accountIds: [2] })).status, 200); assert.match(last().url, /\/accounts\/groups\/5\/update$/)
    assert.equal((await post('/unified/accounts/groups', { groupId: 5, remove: true })).status, 200); assert.match(last().url, /\/accounts\/groups\/5\/delete$/)
    const when = '2030-01-01T10:00', common = { mediaType: 'text', caption: '내용', scheduledAt: when }
    assert.equal((await post('/unified/posts/create', { ...common, groupId: 5, staggerMinutes: 5000 })).status, 422)
    assert.equal((await post('/unified/posts/create', { ...common, accountId: 3, platforms: [] })).status, 422)
    assert.equal((await post('/unified/posts/create', { ...common, groupId: 5, staggerMinutes: 30, platforms: [] })).status, 200)
    assert.equal(last().body.groupId, 5); assert.equal(last().body.staggerMinutes, 30); assert.equal(last().body.accountId, undefined)
    assert.equal((await post('/unified/posts/create', { ...common, accountId: 3, platforms: ['threads'] })).status, 200)
    assert.deepEqual([last().body.accountId, last().body.platforms, last().body.groupId], [3, ['threads'], undefined])
    role = 'Analyst'; assert.equal((await post('/unified/accounts/groups', { name: '묶음', accountIds: [1] })).status, 403)
  } finally { server.close() }
})
