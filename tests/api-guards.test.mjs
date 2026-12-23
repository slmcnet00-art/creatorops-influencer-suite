import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assertApiRole, createRateLimiter, publicErrorBody, secretsEqual } from '../server/apiGuards.js'

const server = readFileSync(new URL('../server/index.js', import.meta.url), 'utf8')

test('Client 역할은 비용이 드는 API를 쓸 수 없고 Analyst는 조회성 API만 쓸 수 있다', () => {
  for (const path of ['/ai/content-guide', '/discovery/youtube/search', '/references/search', '/public/profile-snapshot', '/tracking/refresh']) {
    assert.throws(() => assertApiRole(path, { role: 'Client' }), { status: 403 })
    assert.doesNotThrow(() => assertApiRole(path, { role: 'Marketer' }))
  }
  assert.throws(() => assertApiRole('/ai/campaign-strategy', { role: 'Analyst' }), { status: 403 })
  assert.doesNotThrow(() => assertApiRole('/discovery/youtube/search', { role: 'Analyst' }))
  assert.doesNotThrow(() => assertApiRole('/ai/policy-status', { role: 'Client' }))
  assert.doesNotThrow(() => assertApiRole('/discovery/youtube/search', { role: 'OSDiscoveryRead' }))
  assert.doesNotThrow(() => assertApiRole('/outreach/policy', { role: 'Client' }))
})

test('사용자별 분당 한도를 넘으면 429이고 시간이 지나면 풀린다', () => {
  let clock = 0
  const consume = createRateLimiter({ now: () => clock })
  for (let i = 0; i < 30; i += 1) consume('u1', '/ai/content-guide')
  assert.throws(() => consume('u1', '/ai/content-guide'), { status: 429 })
  assert.doesNotThrow(() => consume('u2', '/ai/content-guide'))
  assert.doesNotThrow(() => consume('u1', '/discovery/youtube/search'))
  assert.doesNotThrow(() => consume(null, '/ai/content-guide'))
  clock = 60_001
  assert.doesNotThrow(() => consume('u1', '/ai/content-guide'))
})

test('상태 코드 없는 내부 오류는 원문을 내보내지 않는다', () => {
  const internal = publicErrorBody({ code: '42501', message: 'permission denied for table workspace_members' })
  assert.equal(internal.status, 500)
  assert.ok(!JSON.stringify(internal.body).includes('workspace_members'))
  assert.equal(publicErrorBody(Object.assign(new Error('query is required.'), { status: 400 })).body.message, 'query is required.')
  assert.equal(publicErrorBody(Object.assign(new Error('An active policy is required.'), { status: 503 })).body.message, 'An active policy is required.')
})

test('비밀값 비교는 길이와 무관하게 정확 일치만 통과한다', () => {
  assert.ok(secretsEqual('short', 'short'))
  assert.ok(!secretsEqual('short', 'shorter'))
  assert.ok(!secretsEqual('', ''))
})

test('진단 엔드포인트와 정책 상태는 인증을 거친다', () => {
  assert.match(server, /app\.get\('\/data-room\/status', requireAdminOrCronAccess,/)
  assert.match(server, /app\.get\('\/ai\/policy-status', requireWorkspaceAccess,/)
  assert.match(server, /assertApiRole\(guardedPath, request\.workspaceUser\)/)
  assert.match(server, /publicErrorBody\(error\)/)
})

test('프로필 이미지 요청이 발송·추적의 요청 한도를 소진하지 않는다', async () => {
  const { createRateLimiter } = await import('../server/apiGuards.js')
  const consume = createRateLimiter({ now: () => 1000 })
  for (let index = 0; index < 500; index += 1) consume('u', '/creators/profile-image')
  assert.doesNotThrow(() => consume('u', '/outreach/send'))
})
