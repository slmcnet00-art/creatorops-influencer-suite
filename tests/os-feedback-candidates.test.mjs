import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import { createDecisionMemory } from '../server/decisionMemory.js'
import { candidateHash, osFeedbackSourceVerifier, registerOsFeedbackCandidates, registerOsFeedbackPrinciples } from '../server/osFeedbackCandidates.js'
import { memorySupabase } from './helpers/memorySupabase.mjs'

const env = {
  CREATOROPS_OS_FEEDBACK_TOKEN: 'feedback-write-' + 'w'.repeat(32),
  CREATOROPS_OS_FEEDBACK_VERIFY_TOKEN: 'feedback-read-' + 'r'.repeat(32),
  CREATOROPS_OS_FEEDBACK_SCOPED_READ_TOKEN: 'principles-read-' + 'p'.repeat(32),
  CREATOROPS_OS_FEEDBACK_PROJECT_IDS: 'sample-project',
  CREATOROPS_OS_TOKEN: 'learning-' + 'l'.repeat(32),
  LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
}
const record = { schemaVersion: 1, sourceSystem: 'miping-os', projectId: 'sample-project', caseId: 'source-case',
  caseVersion: 2, principleVersion: 1, artifactVersion: 3, module: 'campaign', osRunId: 'os-run-1',
  brandId: 'brand-1', productId: 'product-1', market: 'KR', channel: 'youtube',
  featureKey: 'content-guide', sourceSha256: 'b'.repeat(64), outcome: 'needs_revision',
  title: '추천 근거 확인', candidate: '확인한 근거만 추천에 적는다.', rationale: '이전 결과의 근거가 구체적이지 않았다.' }
record.exportId = candidateHash([record.projectId, record.caseId, record.caseVersion])

test('receives, verifies, approves and withdraws a scoped case without changing company rules', async t => {
  const db = memorySupabase({ workspaces: [{ id: 'test', settings: { unrelated: true }, updated_at: '2026-01-01T00:00:00Z' }] })
  let reply = { exportId: record.exportId, active: false }
  const verifier = osFeedbackSourceVerifier({ env, fetcher: async (raw, options) => {
    assert.equal(new URL(raw).searchParams.get('exports'), record.exportId)
    assert.equal(options.headers.authorization, 'Bearer ' + env.CREATOROPS_OS_FEEDBACK_VERIFY_TOKEN)
    return Response.json({ projectId: record.projectId, approvals: [reply] })
  } })
  const memory = createDecisionMemory({ getClient: () => db, workspaceId: 'test', env, verifyOsCandidate: verifier })
  const app = express()
  registerOsFeedbackCandidates(app, { env, receive: memory.receiveOsCandidate })
  registerOsFeedbackPrinciples(app, { env, retrieve: memory.retrieveScoped })
  app.use(express.json())
  memory.register(app, (req, res, next) => {
    if (req.get('Authorization') !== 'Bearer fixture-admin') return res.sendStatus(403)
    req.adminUser = { id: 'admin' }; next()
  })
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  const post = (path, payload, token) => fetch(origin + path, { method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(payload) })
  const intake = (payload, key = env.CREATOROPS_OS_FEEDBACK_TOKEN) => post('/os-bridge/v1/feedback-candidates', payload, key)
  assert.equal((await intake(record, env.CREATOROPS_OS_TOKEN)).status, 401)
  assert.equal((await intake(record, env.CREATOROPS_OS_FEEDBACK_VERIFY_TOKEN)).status, 401)
  assert.equal((await intake({ ...record, projectId: 'other-project' })).status, 403)
  assert.equal((await intake({ ...record, candidate: '가이드 https://example.test/private' })).status, 422)
  assert.equal((await intake({ ...record, candidate: '후보\u0007근거' })).status, 422)
  assert.equal((await intake({ ...record, candidate: 'a'.repeat(12500) })).status, 413)
  const first = await intake(record)
  assert.equal(first.status, 200)
  const receipt = await first.json()
  assert.deepEqual(await (await intake(record)).json(), receipt)
  assert.equal((await intake({ ...record, title: '다른 내용' })).status, 409)
  assert.ok(!JSON.stringify(db.tables).includes(record.candidate))
  assert.equal(db.tables.workspaces[0].settings.unrelated, true)
  const admin = '/admin/decision-memory/' + receipt.id + '/review'
  const scope = { projectId: record.projectId, brandId: record.brandId, productId: record.productId,
    market: record.market, channel: record.channel, stage: 'review' }
  const rules = (override = {}, key = env.CREATOROPS_OS_FEEDBACK_SCOPED_READ_TOKEN) =>
    fetch(origin + '/os-bridge/v1/feedback-principles?' + new URLSearchParams({ ...scope, ...override }),
      { headers: { authorization: 'Bearer ' + key } })
  for (const key of [env.CREATOROPS_OS_TOKEN, env.CREATOROPS_OS_FEEDBACK_TOKEN, env.CREATOROPS_OS_FEEDBACK_VERIFY_TOKEN])
    assert.equal((await rules({}, key)).status, 401)
  assert.equal((await rules({ projectId: 'other-project' })).status, 403)
  assert.equal((await rules({ stage: 'unsupported' })).status, 400)
  assert.equal((await post(admin, { action: 'confirm', revision: 1 }, 'other')).status, 403)
  assert.equal((await post(admin, { action: 'approve', revision: 1 }, 'fixture-admin')).status, 409)
  assert.equal((await post(admin, { action: 'confirm', revision: 1 }, 'fixture-admin')).status, 409)
  Object.assign(reply, { active: true, nativeCaseId: receipt.id, caseVersion: 2,
    scopeSha256: candidateHash([record.projectId, record.brandId, record.productId, record.market,
      record.channel, record.module, record.featureKey, record.osRunId, record.sourceSha256]),
    candidateSha256: candidateHash([record.exportId, 2, 1, 3, record.title, record.candidate, record.rationale, record.outcome]) })
  const response = await post(admin, { action: 'confirm', revision: 1 }, 'fixture-admin')
  assert.equal(response.status, 200)
  const data = (await response.json()).data
  assert.equal(data.cases.length, 1)
  assert.equal(data.cases[0].state, 'confirmed')
  assert.deepEqual((await (await rules()).json()).rules, [])
  assert.equal((await post(admin, { action: 'approve-scoped', revision: 1 }, 'fixture-admin')).status, 409)
  assert.equal((await post(admin, { action: 'approve-scoped', revision: 2 }, 'fixture-admin')).status, 200)
  const { fingerprint, ...body } = await (await rules()).json()
  assert.equal(fingerprint, candidateHash(body))
  assert.deepEqual(body, { scope, rules: [{ id: receipt.id, version: 3, featureKey: record.featureKey, instruction: record.candidate }] })
  assert.deepEqual((await (await rules({ productId: 'other-product' })).json()).rules, [])
  assert.deepEqual((await (await rules({ brandId: 'other-brand' })).json()).rules, [])
  assert.deepEqual((await (await rules({ market: 'US' })).json()).rules, [])
  assert.deepEqual(await memory.retrieve(record.featureKey), { revision: 0, rules: [] })
  assert.deepEqual(await memory.observe(), { revision: 0, states: [] })
  reply = { ...reply, candidateSha256: '0'.repeat(64) }
  assert.equal((await rules()).status, 503)
  reply = { exportId: record.exportId, active: false }
  assert.deepEqual((await (await rules()).json()).rules, [])
  const retired = await post(admin, { action: 'retire-scoped', revision: 3 }, 'fixture-admin')
  assert.equal(retired.status, 200)
  assert.equal((await retired.json()).data.cases[0].state, 'confirmed')
  assert.equal((await post(admin, { action: 'approve-scoped', revision: 4 }, 'fixture-admin')).status, 409)
})
