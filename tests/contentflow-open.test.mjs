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

test('예약 콘텐츠: 조회는 열람 권한, 변경은 작성 권한이 필요하고 제작 서버의 거절 사유를 그대로 전한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64') }, code = 'cfu_' + 'f'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { posts: [], editEnabled: true } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const change = { postId: 3, title: 't', caption: 'c', hashtags: '#h', scheduledAt: '2027-01-05T09:30' }
  try {
    assert.equal((await fetch(base + '/unified/posts?brandId=7')).status, 200)
    assert.equal(calls[0].url, CONTENTFLOW_ORIGIN + '/unified/bridge/posts?status=open')
    assert.equal((await fetch(base + '/unified/posts?brandId=7&status=x')).status, 422)
    assert.equal((await post('/unified/guardian/check', { caption: '문구' })).status, 200)
    assert.deepEqual(JSON.parse(calls[1].options.body), { title: '', caption: '문구', hashtags: '', platforms: [] })
    assert.equal((await post('/unified/posts/update', change)).status, 403)
    role = 'Marketer'
    assert.equal((await post('/unified/posts/update', { ...change, scheduledAt: '' })).status, 422)
    assert.equal((await post('/unified/posts/update', { ...change, scheduledAt: '2027-01-05 09:30' })).status, 422)
    assert.equal((await post('/unified/posts/update', { ...change, caption: 'x'.repeat(5001) })).status, 422)
    assert.equal(calls.length, 2)
    assert.equal((await post('/unified/posts/update', change)).status, 200)
    assert.equal(calls[2].url, CONTENTFLOW_ORIGIN + '/unified/bridge/posts/3/update')
    reply = { status: 422, body: { detail: '예약 시간은 현재 이후로 정해주세요.' } }
    const refused = await post('/unified/posts/update', change)
    assert.equal(refused.status, 422); assert.equal((await refused.json()).message, '예약 시간은 현재 이후로 정해주세요.')
    reply = { status: 409, body: { detail: '발행 중이거나 이미 발행된 콘텐츠는 바꿀 수 없습니다.' } }
    assert.match((await (await post('/unified/posts/update', change)).json()).message, /이미 발행된/)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('자동 응답 규칙: 저장·켜기는 작성 권한 팀원만, 입력을 검증해 제작 서버로 전달한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 10).toString('base64') }, code = 'cfu_' + 'g'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { flow: { id: 5 } } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const rule = { flowId: 5, name: '링크 안내', keyword: '링크', replyText: 'DM 확인해주세요', dmText: '링크입니다' }
  try {
    assert.equal((await post('/unified/flows/save', rule)).status, 403)
    assert.equal((await post('/unified/flows/toggle', { flowId: 5, active: true })).status, 403)
    role = 'Manager'
    assert.equal((await post('/unified/flows/save', { ...rule, name: ' ' })).status, 422)
    assert.equal((await post('/unified/flows/save', { ...rule, replyText: '', dmText: ' ' })).status, 422)
    assert.equal((await post('/unified/flows/save', { ...rule, flowId: undefined })).status, 422)
    assert.equal((await post('/unified/flows/toggle', { flowId: 5, active: 'yes' })).status, 422)
    assert.equal(calls.length, 0)
    assert.equal((await post('/unified/flows/save', rule)).status, 200)
    assert.equal(calls[0].url, CONTENTFLOW_ORIGIN + '/unified/bridge/flows/save')
    assert.deepEqual(JSON.parse(calls[0].options.body), { name: '링크 안내', keyword: '링크', replyText: 'DM 확인해주세요', dmText: '링크입니다', flowId: 5 })
    assert.equal((await post('/unified/flows/save', { ...rule, flowId: undefined, accountId: 10 })).status, 200)
    assert.equal(JSON.parse(calls[1].options.body).accountId, 10)
    reply = { status: 409, body: { detail: '고객 자동응답이 서비스 설정에서 잠겨 있습니다. 별도 운영 승인이 필요합니다.' } }
    const locked = await post('/unified/flows/toggle', { flowId: 5, active: true })
    assert.equal(locked.status, 409); assert.match((await locked.json()).message, /잠겨 있습니다/)
    assert.equal(calls.at(-1).url, CONTENTFLOW_ORIGIN + '/unified/bridge/flows/5/toggle')
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('숏폼 대본 생성: 작성 권한 팀원만 요청하고, 유료 호출 전에 입력을 검증한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 11).toString('base64') }, code = 'cfu_' + 'h'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { draft: { itemId: 9, scripts: [] } } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const make = body => fetch(base + '/unified/drafts/shortform', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, planItemId: 4, platform: 'instagram', ...body }) })
  try {
    assert.equal((await fetch(base + '/unified/drafts?brandId=7&itemId=9')).status, 200)
    assert.equal(calls[0].url, CONTENTFLOW_ORIGIN + '/unified/bridge/drafts/9')
    assert.equal((await fetch(base + '/unified/drafts?brandId=7&itemId=shortform')).status, 422)
    assert.equal((await make()).status, 403)
    role = 'Marketer'
    for (const bad of [{ platform: 'naver' }, { tone: '공격적인' }, { planItemId: 'x' }]) assert.equal((await make(bad)).status, 422)
    assert.equal(calls.length, 1)
    assert.equal((await make()).status, 200)
    assert.equal(calls[1].url, CONTENTFLOW_ORIGIN + '/unified/bridge/drafts/shortform')
    assert.deepEqual(JSON.parse(calls[1].options.body), { planItemId: 4, platform: 'instagram', tone: '친근한' })
    for (const bad of [{ format: 'vlog' }, { visualMode: 'drone' }]) assert.equal((await make({ package: true, ...bad })).status, 422)
    assert.equal((await make({ package: true, format: 'before_after' })).status, 200)
    assert.deepEqual(JSON.parse(calls.pop().options.body), { planItemId: 4, platform: 'instagram', tone: '친근한', package: true, format: 'before_after', visualMode: 'mixed' })
    const kind = (name, body) => fetch(base + '/unified/drafts/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, planItemId: 4, ...body }) })
    for (const [name, bad] of [['image', {}], ['image', { platform: 'naver' }], ['article', { articleType: '논문' }], ['article', { wordCount: '9000자' }]]) assert.equal((await kind(name, bad)).status, 422)
    assert.equal((await kind('video', { platform: 'instagram' })).status, 404)
    assert.equal(calls.length, 2)
    assert.equal((await kind('image', { platform: 'instagram', tone: '감성적인' })).status, 200)
    assert.deepEqual([calls[2].url, JSON.parse(calls[2].options.body)], [CONTENTFLOW_ORIGIN + '/unified/bridge/drafts/image', { planItemId: 4, platform: 'instagram' }])
    assert.equal((await kind('article', { articleType: '뉴스레터' })).status, 200)
    assert.deepEqual([calls[3].url, JSON.parse(calls[3].options.body)], [CONTENTFLOW_ORIGIN + '/unified/bridge/drafts/article', { planItemId: 4, articleType: '뉴스레터', wordCount: '800자' }])
    reply = { status: 409, body: { detail: '같은 기획의 대본을 방금 만들었습니다. 목록을 새로고침해 확인해주세요.' } }
    assert.match((await (await make()).json()).message, /방금 만들었습니다/)
    reply = { status: 502, body: { detail: 'AI API 키가 필요합니다. 관리자에서 Claude, Gemini 또는 OpenAI 설정을 확인해주세요.' } }
    const failed = await make(); assert.equal(failed.status, 502); assert.match((await failed.json()).message, /AI API 키가 필요합니다/)
    reply = { status: 403, body: { detail: '이 연결은 초안 생성을 허용하지 않았습니다.' } }
    assert.match((await (await make()).json()).message, /초안 생성을 허용하지 않았습니다/)
    reply = { status: 422, body: { detail: '연결 기획의 확정 훅·필수 장면·CTA가 누락돼 저장하지 않았습니다. 원본 기획으로 다시 생성해주세요.' } }
    assert.match((await (await make()).json()).message, /누락돼 저장하지 않았습니다/)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('새 예약·취소·즉시 발행: 작성 권한 팀원만 요청하고 입력을 먼저 검증한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 13).toString('base64') }, code = 'cfu_' + 'p'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { post: { id: 5, status: 'pending' } } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = (path, body) => fetch(base + '/unified/posts/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const fresh = { accountId: 10, mediaType: 'short', platforms: ['instagram'], title: '새 예약', caption: '일상', hashtags: '#a', driveFileId: 'f1', driveFileName: 'clip.mp4', scheduledAt: '2027-01-05T09:00' }
  try {
    assert.equal((await fetch(base + '/unified/posts/options?brandId=7')).status, 200)
    assert.equal(calls[0].url, CONTENTFLOW_ORIGIN + '/unified/bridge/posts/options')
    // Drive file names are the brand's own material: reading roles do not list them.
    assert.equal((await fetch(base + '/unified/posts/drive-files?brandId=7')).status, 403)
    for (const path of ['create', 'delete', 'publish-now']) assert.equal((await post(path, { ...fresh, postId: 5 })).status, 403)
    assert.equal(calls.length, 1)
    role = 'Marketer'
    assert.equal((await fetch(base + '/unified/posts/drive-files?brandId=7')).status, 200)
    for (const bad of [{ mediaType: 'live' }, { platforms: [] }, { platforms: ['naver'] }, { scheduledAt: 'tomorrow' }, { accountId: 'x' }, { caption: 'a'.repeat(5001) }, { sourceItemId: 'x' }]) assert.equal((await post('create', { ...fresh, ...bad })).status, 422, JSON.stringify(bad))
    assert.equal(calls.length, 2)
    assert.equal((await post('create', { ...fresh, sourceItemId: 9 })).status, 200)
    assert.deepEqual([calls[2].url, JSON.parse(calls[2].options.body)], [CONTENTFLOW_ORIGIN + '/unified/bridge/posts/create', { ...fresh, sourceItemId: 9 }])
    assert.equal((await post('delete', { postId: 5 })).status, 200)
    assert.equal(calls[3].url, CONTENTFLOW_ORIGIN + '/unified/bridge/posts/5/delete')
    assert.equal((await post('publish-now', { postId: '../5' })).status, 422)
    reply = { status: 403, body: { detail: '이 연결은 즉시 발행을 허용하지 않았습니다.' } }
    const refused = await post('publish-now', { postId: 5 })
    assert.equal(refused.status, 403); assert.match((await refused.json()).message, /즉시 발행을 허용하지 않았습니다/)
    assert.equal(calls.at(-1).url, CONTENTFLOW_ORIGIN + '/unified/bridge/posts/5/publish-now')
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('검색 순위: 읽기 권한 팀원도 조회하고, 입력은 먼저 검증하며 실패 사유를 그대로 전한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 17).toString('base64') }, code = 'cfu_' + 's'.repeat(43), calls = []
  let reply = { status: 200, body: { keywords: [] } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role: 'Analyst' }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = (path, body) => fetch(base + '/unified/seo/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  try {
    assert.equal((await fetch(base + '/unified/seo/sites?brandId=7')).status, 200)
    for (const [path, bad] of [['rank', { siteUrl: '' }], ['rank', { siteUrl: 'https://a.example/', days: 365 }], ['rank', { siteUrl: 'https://a.example/', keywords: 'x' }], ['naver-rank', { blogUrl: 'b', keywords: [] }], ['naver-rank', { blogUrl: '', keywords: ['a'] }], ['naver-rank', { blogUrl: 'b', keywords: Array(11).fill('a') }]]) assert.equal((await post(path, bad)).status, 422, JSON.stringify(bad))
    assert.equal(calls.length, 1)
    assert.equal((await post('rank', { siteUrl: ' https://a.example/ ', days: 7, keywords: [' 세럼 '] })).status, 200)
    assert.deepEqual([calls[1].url, JSON.parse(calls[1].options.body)], [CONTENTFLOW_ORIGIN + '/unified/bridge/seo/rank', { siteUrl: 'https://a.example/', days: 7, keywords: ['세럼'] }])
    reply = { status: 409, body: { detail: 'GSC 인증 만료 — Google 계정 재연결 필요' } }
    assert.match((await (await post('naver-rank', { blogUrl: 'b', keywords: ['a'] })).json()).message, /Google 계정 재연결 필요/)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('채널 전략: 조회는 누구나, 저장은 작성 권한 팀원만 하며 입력을 먼저 검증한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 19).toString('base64') }, code = 'cfu_' + 't'.repeat(43), calls = []
  let role = 'Analyst'
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify({ strategies: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const save = body => fetch(base + '/unified/strategies', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const good = { channelName: ' 일상 스킨케어 ', platform: 'instagram', persona: '언니', shortformPerDay: 1 }
  try {
    assert.equal((await fetch(base + '/unified/strategies?brandId=7')).status, 200)
    assert.equal((await save(good)).status, 403)
    role = 'Marketer'
    for (const bad of [{ channelName: '  ' }, { platform: 'naver' }, { shortformPerDay: 21 }, { imagePerWeek: 1.5 }, { persona: 'a'.repeat(2001) }, { series: ['a'] }]) assert.equal((await save({ ...good, ...bad })).status, 422, JSON.stringify(bad))
    assert.equal(calls.length, 1)
    assert.equal((await save({ ...good, brand_id: 99 })).status, 200)
    assert.deepEqual([calls[1].url, JSON.parse(calls[1].options.body)], [CONTENTFLOW_ORIGIN + '/unified/bridge/strategies', { platform: 'instagram', channelName: '일상 스킨케어', persona: '언니', targetAudience: '', tone: '', contentPillars: '', series: '', commentKeyword: '', dmTemplate: '', shortformPerDay: 1, imagePerWeek: 0, articlePerWeek: 0 }])
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('레퍼런스 랩: 조회는 누구나, 저장·가이드·보관은 작성 권한 팀원만 하며 주소는 https 만 받는다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 23).toString('base64') }, code = 'cfu_' + 'r'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { references: [] } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = (path, body) => fetch(base + '/unified/references' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const good = { platform: 'instagram', contentType: 'shortform', url: ' https://example.com/reel/1 ', title: '반쪽 비교', caption: '4시간 뒤', viewCount: 1200 }
  try {
    assert.equal((await fetch(base + '/unified/references?brandId=7&contentType=shortform')).status, 200)
    assert.equal(calls[0].url, CONTENTFLOW_ORIGIN + '/unified/bridge/references?contentType=shortform')
    assert.equal((await fetch(base + '/unified/references?brandId=7&contentType=live')).status, 422)
    assert.equal((await fetch(base + '/unified/references/item?brandId=7&referenceId=4')).status, 200)
    assert.equal((await fetch(base + '/unified/references/item?brandId=7&referenceId=4/analyze')).status, 422)
    for (const [path, body] of [['', good], ['/analyze', { referenceId: 4 }], ['/archive', { referenceId: 4 }]]) assert.equal((await post(path, body)).status, 403)
    assert.equal(calls.length, 2)
    role = 'Marketer'
    for (const bad of [{ platform: 'naver' }, { contentType: 'live' }, { url: 'http://example.com/a' }, { url: 'javascript:alert(1)' }, { url: '', title: ' ' }, { viewCount: 1.5 }, { transcript: 'a'.repeat(20001) }]) assert.equal((await post('', { ...good, ...bad })).status, 422, JSON.stringify(bad))
    assert.equal(calls.length, 2)
    assert.equal((await post('', good)).status, 200)
    assert.deepEqual(JSON.parse(calls[2].options.body), { platform: 'instagram', contentType: 'shortform', url: 'https://example.com/reel/1', title: '반쪽 비교', creator: '', caption: '4시간 뒤', transcript: '', notes: '', viewCount: 1200 })
    assert.equal((await post('/archive', { referenceId: 4 })).status, 200)
    assert.equal(calls[3].url, CONTENTFLOW_ORIGIN + '/unified/bridge/references/4/archive')
    reply = { status: 502, body: { detail: 'AI API 키가 필요합니다' } }
    const failed = await post('/analyze', { referenceId: 4 })
    assert.equal(failed.status, 502); assert.match((await failed.json()).message, /AI API 키가 필요합니다/)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('폴더 자동 스캔: 설정 조회는 누구나, 폴더 목록과 저장은 작성 권한 팀원만 하며 거절 사유를 전한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 29).toString('base64') }, code = 'cfu_' + 'a'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { config: {} } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const save = body => fetch(base + '/unified/autoscan/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const good = { accountId: 10, folderId: 'folder_1', platforms: ['instagram'], mediaType: 'reel', tone: '친근한', mode: 'queue', keywords: '루틴', intervalDays: 2, dailyLimit: 1, skipWeekends: true }
  try {
    assert.equal((await fetch(base + '/unified/autoscan?brandId=7')).status, 200)
    assert.equal((await fetch(base + '/unified/autoscan/folders?brandId=7')).status, 403)
    assert.equal((await save(good)).status, 403)
    role = 'Marketer'
    assert.equal((await fetch(base + '/unified/autoscan/folders?brandId=7&parentId=a%2Fb')).status, 422)
    assert.equal((await fetch(base + '/unified/autoscan/folders?brandId=7&parentId=f_1')).status, 200)
    assert.equal(calls[1].url, CONTENTFLOW_ORIGIN + '/unified/bridge/autoscan/folders?parentId=f_1')
    for (const bad of [{ accountId: 'x' }, { folderId: '../x' }, { platforms: [] }, { mediaType: 'live' }, { mode: 'weekly' }, { intervalDays: 0 }, { dailyLimit: 21 }, { skipWeekends: 'on' }, { startAt: 'soon' }]) assert.equal((await save({ ...good, ...bad })).status, 422, JSON.stringify(bad))
    assert.equal(calls.length, 2)
    assert.equal((await save(good)).status, 200)
    assert.deepEqual(JSON.parse(calls[2].options.body), { ...good, active: true, startAt: '' })
    assert.equal((await save({ accountId: 10, active: false, mode: 'immediate' })).status, 200)
    assert.deepEqual(JSON.parse(calls[3].options.body), { accountId: 10, active: false })
    reply = { status: 403, body: { detail: '이 연결은 즉시 발행을 허용하지 않았습니다.' } }
    assert.match((await (await save({ ...good, mode: 'immediate' })).json()).message, /즉시 발행을 허용하지 않았습니다/)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('채널 계정 일시 중지·다시 켜기: 작성 권한 팀원만 요청하고 거절 사유를 전한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 31).toString('base64') }, code = 'cfu_' + 'c'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { id: 10, active: false } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = (action, accountId) => fetch(base + '/unified/accounts/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, accountId }) })
  try {
    assert.equal((await post('pause', 10)).status, 403)
    role = 'Marketer'
    assert.equal((await post('pause', '10/x')).status, 422)
    assert.equal(calls.length, 0)
    assert.equal((await post('pause', 10)).status, 200)
    assert.equal(calls[0].url, CONTENTFLOW_ORIGIN + '/unified/bridge/accounts/10/pause')
    reply = { status: 409, body: { detail: '연결이 해제된 계정입니다. 공식 로그인으로 다시 연결한 뒤 켜주세요.' } }
    const refused = await post('resume', 10)
    assert.equal(refused.status, 409); assert.match((await refused.json()).message, /다시 연결한 뒤/)
    assert.equal((await post('delete', 10)).status, 404)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('대량 제작: 조회는 누구나, 저장·초안 생성은 작성 권한 팀원만 하며 항목을 먼저 검증한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 37).toString('base64') }, code = 'cfu_' + 'b'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { batches: [] } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = (path, body) => fetch(base + '/unified/batches' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const rows = [{ type: 'shortform', subject: ' 세럼 루틴 ', goal: '저장 유도', extra: 'x' }]
  try {
    assert.equal((await fetch(base + '/unified/batches?brandId=7')).status, 200)
    assert.equal((await fetch(base + '/unified/batches/item?brandId=7&batchId=3')).status, 200)
    assert.equal(calls[1].url, CONTENTFLOW_ORIGIN + '/unified/bridge/batches/3')
    assert.equal((await post('', { rows })).status, 403)
    assert.equal((await post('/generate', { batchId: 3 })).status, 403)
    role = 'Marketer'
    for (const bad of [{ rows: [] }, { rows: 'x' }, { rows: [{ type: 'live', subject: 'a' }] }, { rows: [{ type: 'image', subject: ' ' }] }, { rows: Array(31).fill(rows[0]) }, { rows, title: 'a'.repeat(201) }, { rows: [null] }]) assert.equal((await post('', bad)).status, 422, JSON.stringify(bad).slice(0, 60))
    assert.equal(calls.length, 2)
    assert.equal((await post('', { title: '1주차', rows })).status, 200)
    assert.deepEqual(JSON.parse(calls[2].options.body), { title: '1주차', rows: [{ type: 'shortform', subject: '세럼 루틴', goal: '저장 유도', schedule: '', instructions: '' }] })
    reply = { status: 403, body: { detail: '이 연결은 초안 생성을 허용하지 않았습니다.' } }
    const refused = await post('/generate', { batchId: 3 })
    assert.equal(refused.status, 403); assert.match((await refused.json()).message, /초안 생성을 허용하지 않았습니다/)
    assert.equal(calls.at(-1).url, CONTENTFLOW_ORIGIN + '/unified/bridge/batches/3/generate')
    for (const bad of [{ action: 'publish', itemIds: [1] }, { action: 'hold', itemIds: [] }, { action: 'hold', itemIds: ['1'] }]) assert.equal((await post('/review', { batchId: 3, ...bad })).status, 422)
    reply = { status: 200, body: { rows: [], blocked: [] } }
    assert.equal((await post('/review', { batchId: 3, itemIds: [11], action: 'approve' })).status, 200)
    assert.deepEqual([calls.at(-1).url, JSON.parse(calls.at(-1).options.body)], [CONTENTFLOW_ORIGIN + '/unified/bridge/batches/3/review', { itemIds: [11], action: 'approve' }])
    role = 'Analyst'
    assert.equal((await post('/review', { batchId: 3, itemIds: [11], action: 'hold' })).status, 403)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('파일 생성: 내역 조회는 누구나, 생성·재시도는 작성 권한 팀원만 하며 거절 사유를 전한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 41).toString('base64') }, code = 'cfu_' + 'g'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { jobs: [] } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = (path, body) => fetch(base + '/unified/generation' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const good = { itemId: 12, contentType: 'image', prompt: ' 세럼 클로즈업 ', count: 2 }
  try {
    assert.equal((await fetch(base + '/unified/generation?brandId=7&itemId=12')).status, 200)
    assert.equal(calls[0].url, CONTENTFLOW_ORIGIN + '/unified/bridge/generation/12')
    assert.equal((await post('', good)).status, 403)
    assert.equal((await post('/retry', { jobId: 3 })).status, 403)
    role = 'Marketer'
    for (const bad of [{ contentType: 'gif' }, { prompt: ' ' }, { count: 5 }, { count: 1.5 }, { itemId: 'x/1' }, { prompt: 'a'.repeat(4001) }]) assert.equal((await post('', { ...good, ...bad })).status, 422, JSON.stringify(bad).slice(0, 40))
    assert.equal(calls.length, 1)
    assert.equal((await post('', good)).status, 200)
    assert.deepEqual([calls[1].url, JSON.parse(calls[1].options.body)], [CONTENTFLOW_ORIGIN + '/unified/bridge/generation/12', { contentType: 'image', prompt: '세럼 클로즈업', count: 2 }])
    reply = { status: 409, body: { detail: '관리자에서 이 유형의 생성 엔진을 설정해야 합니다.' } }
    assert.match((await (await post('', good)).json()).message, /생성 엔진을 설정/)
    assert.equal((await post('/retry', { jobId: 3 })).status, 409)
    assert.equal(calls.at(-1).url, CONTENTFLOW_ORIGIN + '/unified/bridge/generation/jobs/3/retry')
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('초안 문구 수정: 작성 권한 팀원만 요청하고, 형식을 검증한 뒤 누락 사유를 그대로 전한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 43).toString('base64') }, code = 'cfu_' + 'e'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { draft: { itemId: 12 } } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const edit = body => fetch(base + '/unified/drafts/edit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, itemId: 12, ...body }) })
  try {
    assert.equal((await edit({ fields: { uploadText: 'x' } })).status, 403)
    role = 'Marketer'
    for (const bad of [{}, { fields: {} }, { fields: [] }, { fields: { uploadText: 3 } }, { fields: { 'a.b': 'x' } }, { fields: { uploadText: 'x' }, variant: 9 }, { fields: { sections: [{ subtitle: 1, content: 'x' }] } }, { fields: { uploadText: 'x' }, itemId: '1/2' }]) assert.equal((await edit(bad)).status, 422, JSON.stringify(bad))
    assert.equal(calls.length, 0)
    assert.equal((await edit({ variant: 0, fields: { uploadText: '고친 문구', sections: [{ subtitle: 's', content: 'c', extra: 1 }] } })).status, 200)
    assert.deepEqual([calls[0].url, JSON.parse(calls[0].options.body)], [CONTENTFLOW_ORIGIN + '/unified/bridge/drafts/12/edit', { fields: { uploadText: '고친 문구', sections: [{ subtitle: 's', content: 'c' }] }, variant: 0 }])
    reply = { status: 422, body: { detail: '연결 기획의 확정 훅·필수 장면·CTA가 누락돼 저장하지 않았습니다.' } }
    assert.match((await (await edit({ fields: { uploadText: 'x' } })).json()).message, /누락돼 저장하지 않았습니다/)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('지표 새로고침: 작성 권한 팀원만 요청한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 47).toString('base64') }, code = 'cfu_' + 'm'.repeat(43), calls = []
  let role = 'Analyst'
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify({ updated: 2, checked: 3, hasMore: false }), { status: 200, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = () => fetch(base + '/unified/metrics/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7 }) })
  try {
    assert.equal((await post()).status, 403)
    role = 'Marketer'
    const done = await post()
    assert.deepEqual([done.status, (await done.json()).data, calls[0].url, calls[0].options.method], [200, { updated: 2, checked: 3, hasMore: false }, CONTENTFLOW_ORIGIN + '/unified/bridge/metrics/refresh', 'POST'])
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('아바타 제작: 읽기는 모두, 저장·음성·영상·검수는 작성 권한 팀원만, 단계별 거절 사유를 그대로 전한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 53).toString('base64') }, code = 'cfu_' + 'v'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { plan: { id: 5 }, plans: [] } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = (path, body) => fetch(base + '/unified/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const plan = { title: '세럼', script: '원고', imageUrl: 'https://assets.example.com/p.jpg', durationSeconds: 15, rightsConfirmed: true }
  try {
    assert.equal((await fetch(base + '/unified/avatars?brandId=7')).status, 200)
    for (const [path, body] of [['avatars', plan], ['avatars/voice', { planId: 5 }], ['avatars/video', { planId: 5, voiceApproved: true }], ['avatars/review', { jobId: 9, checks: { identity: true } }]]) assert.equal((await post(path, body)).status, 403, path)
    role = 'Marketer'; calls.length = 0
    for (const [path, body] of [['avatars', { ...plan, rightsConfirmed: false }], ['avatars', { ...plan, script: ' ' }], ['avatars', { ...plan, durationSeconds: '15' }], ['avatars', { ...plan, title: 3 }], ['avatars/voice', { planId: 'x' }],
      ['avatars/video', { planId: 5 }], ['avatars/video', { planId: 5, voiceApproved: 'yes' }], ['avatars/video', { planId: 5, voiceApproved: true, voiceJobId: '3' }], ['avatars/review', { jobId: 9 }], ['avatars/review', { jobId: 9, checks: { identity: 'yes' } }], ['avatars/review', { jobId: 9, checks: { identity: true }, notes: 3 }]]) assert.equal((await post(path, body)).status, 422, path + JSON.stringify(body))
    assert.equal(calls.length, 0)
    assert.equal((await post('avatars', { ...plan, extra: 'x', parentPlanId: 4, revisionNote: '수정' })).status, 200)
    const sent = JSON.parse(calls[0].options.body)
    assert.deepEqual([calls[0].url, sent.script, sent.rightsConfirmed, sent.parentPlanId, 'extra' in sent, 'brandId' in sent], [CONTENTFLOW_ORIGIN + '/unified/bridge/avatars', '원고', true, 4, false, false])
    await post('avatars/voice', { planId: 5 }); await post('avatars/video', { planId: 5, voiceApproved: true, voiceJobId: 3 }); await post('avatars/review', { jobId: 9, checks: { identity: true, speech: false }, notes: '발음' })
    assert.deepEqual(calls.slice(1).map(call => [call.url.replace(CONTENTFLOW_ORIGIN + '/unified/bridge/', ''), JSON.parse(call.options.body)]), [['avatars/5/voice', {}], ['avatars/5/video', { voiceApproved: true, voiceJobId: 3 }], ['avatars/jobs/9/review', { checks: { identity: true, speech: false }, notes: '발음' }]])
    reply = { status: 409, body: { detail: 'Typecast 미리듣기 음성 생성이 완료되어야 합니다.' } }
    assert.match((await (await post('avatars/video', { planId: 5, voiceApproved: true, voiceJobId: 3 })).json()).message, /미리듣기 음성 생성이 완료/)
    reply = { status: 403, body: { detail: '이 연결은 초안 생성을 허용하지 않았습니다.' } }
    assert.match((await (await post('avatars/voice', { planId: 5 })).json()).message, /초안 생성을 허용하지/)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('우수 소재 저장: 작성 권한 팀원만, 지표가 없다는 사유는 그대로 전한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 59).toString('base64') }, code = 'cfu_' + 'w'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { referenceId: 4, existing: false } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = postId => fetch(base + '/unified/posts/winner', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, postId }) })
  try {
    assert.equal((await post(2)).status, 403)
    role = 'Marketer'
    assert.equal((await post('2:instagram')).status, 422)
    assert.equal(calls.length, 0)
    const done = await post(2)
    assert.deepEqual([done.status, (await done.json()).data, calls[0].url], [200, { referenceId: 4, existing: false }, CONTENTFLOW_ORIGIN + '/unified/bridge/posts/2/winner'])
    reply = { status: 409, body: { detail: '보고서 원천 데이터가 없습니다. 먼저 지표를 갱신해주세요.' } }
    assert.match((await (await post(2)).json()).message, /먼저 지표를 갱신/)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('대량 제작 예약·현지화: 작성 권한 팀원만, 형식 검증 뒤 전달하고 거절 사유를 그대로 전한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 61).toString('base64') }, code = 'cfu_' + 's'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { variants: [], scheduled: [] } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = (path, body) => fetch(base + '/unified/batches/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, batchId: 3, ...body }) })
  const plan = { startAt: '2027-01-04T09:00', platformsByType: { article: ['wordpress'] }, itemsPerDay: 2 }, local = { itemId: 5, primaryLocale: 'ko-KR', targets: ['ja-JP'] }
  try {
    assert.equal((await fetch(base + '/unified/batches/localizations?brandId=7&batchId=3')).status, 200)
    assert.equal((await post('schedule', plan)).status, 403)
    assert.equal((await post('localize', local)).status, 403)
    role = 'Marketer'; calls.length = 0
    for (const bad of [{ ...plan, startAt: '2027-01-04 09:00' }, { ...plan, startAt: '2027-01-04T09:00+09:00' }, { ...plan, platformsByType: {} }, { ...plan, platformsByType: { live: ['instagram'] } }, { ...plan, platformsByType: { article: [] } }, { ...plan, platformsByType: { article: ['a b'] } }, { ...plan, itemsPerDay: 0 }, { ...plan, minutesBetween: '60' }, { ...plan, batchId: 'x' }]) assert.equal((await post('schedule', bad)).status, 422, JSON.stringify(bad))
    for (const bad of [{ ...local, itemId: '5' }, { ...local, primaryLocale: 'korea' }, { ...local, targets: ['ko-KR'] }, { ...local, targets: ['ja-JP', 'ja-JP'] }, { ...local, targets: 'ja-JP' }]) assert.equal((await post('localize', bad)).status, 422, JSON.stringify(bad))
    assert.equal(calls.length, 0)
    assert.equal((await post('schedule', { ...plan, extra: 1 })).status, 200)
    assert.equal((await post('localize', local)).status, 200)
    assert.deepEqual(calls.map(call => [call.url.replace(CONTENTFLOW_ORIGIN + '/unified/bridge/', ''), JSON.parse(call.options.body)]), [['batches/3/schedule', { startAt: '2027-01-04T09:00', platformsByType: { article: ['wordpress'] }, itemsPerDay: 2 }], ['batches/3/localize', { itemId: 5, primaryLocale: 'ko-KR', targets: ['ja-JP'] }]])
    reply = { status: 409, body: { detail: '이미 예약으로 넘긴 배치입니다. 남은 항목은 예약 탭에서 등록해주세요.' } }
    assert.match((await (await post('schedule', plan)).json()).message, /이미 예약으로 넘긴 배치/)
    reply = { status: 403, body: { detail: '이 연결은 초안 생성을 허용하지 않았습니다.' } }
    assert.match((await (await post('localize', local)).json()).message, /초안 생성을 허용하지/)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('레퍼런스 라이브러리: 읽기는 모두, 저장은 작성 권한 팀원만, 저장된 미리보기 경로만 ContentFlow 주소로 바꾼다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 67).toString('base64') }, code = 'cfu_' + 'l'.repeat(43), calls = []
  let role = 'Analyst'
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  const entries = [{ entryId: 1, thumbnail: 'https://cdn.example.com/a.jpg', thumbnailPath: '' }, { entryId: 2, thumbnail: '', thumbnailPath: '/studio/reference-library/2/thumbnail' }, { entryId: 3, thumbnail: '', thumbnailPath: '//evil.example/x' }]
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(options.method === 'POST' ? { reference: { id: 9 }, existing: false } : { entries, total: 3, page: 1, pages: 1, categories: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const save = entryId => fetch(base + '/unified/library/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, entryId }) })
  try {
    for (const bad of ['scope=all', 'platform=blog', 'sort=x', 'page=abc', 'category=A%20B', 'q=' + 'a'.repeat(101)]) assert.equal((await fetch(base + '/unified/library?brandId=7&' + bad)).status, 422, bad)
    assert.equal(calls.length, 0)
    const listed = await (await fetch(base + '/unified/library?brandId=7&category=food&q=dip&page=2')).json()
    assert.equal(calls[0].url, CONTENTFLOW_ORIGIN + '/unified/bridge/library?scope=public&category=food&platform=&q=dip&sort=views&page=2')
    assert.deepEqual(listed.data.entries, [{ entryId: 1, thumbnail: 'https://cdn.example.com/a.jpg' }, { entryId: 2, thumbnail: CONTENTFLOW_ORIGIN + '/studio/reference-library/2/thumbnail' }, { entryId: 3, thumbnail: '' }])
    assert.equal((await save(2)).status, 403)
    role = 'Marketer'
    assert.equal((await save('2/x')).status, 422)
    const done = await save(2)
    assert.deepEqual([done.status, (await done.json()).data.existing, calls.at(-1).url], [200, false, CONTENTFLOW_ORIGIN + '/unified/bridge/library/2/save'])
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('레퍼런스 주소 불러오기: 작성 권한 팀원만, https 주소만 전달한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 71).toString('base64') }, code = 'cfu_' + 'u'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { title: '세럼 루틴', viewCount: null, warnings: [] } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const look = url => fetch(base + '/unified/references/lookup?brandId=7&url=' + encodeURIComponent(url))
  try {
    assert.equal((await look('https://www.youtube.com/shorts/abcdefghijk')).status, 403)
    role = 'Marketer'
    for (const bad of ['', 'http://www.youtube.com/a', 'javascript:alert(1)', 'https://a b']) assert.equal((await look(bad)).status, 422, bad)
    assert.equal(calls.length, 0)
    const done = await look('https://www.youtube.com/shorts/abcdefghijk?x=1&y=2')
    assert.deepEqual([done.status, (await done.json()).data.title, calls[0].url], [200, '세럼 루틴', CONTENTFLOW_ORIGIN + '/unified/bridge/references-lookup?url=' + encodeURIComponent('https://www.youtube.com/shorts/abcdefghijk?x=1&y=2')])
    reply = { status: 422, body: { detail: 'YouTube·TikTok·Instagram 의 https 주소만 불러올 수 있습니다.' } }
    assert.match((await (await look('https://example.com/a')).json()).message, /https 주소만 불러올 수/)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('레퍼런스 새로 찾기: 작성 권한 팀원만, 조건을 검증한 뒤 전달한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 73).toString('base64') }, code = 'cfu_' + 'f'.repeat(43), calls = []
  let role = 'Analyst'
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify({ videos: [], unavailable: 'YouTube API 키가 설정되지 않았습니다.', filters: {} }), { status: 200, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const find = query => fetch(base + '/unified/library/search?brandId=7&' + query)
  try {
    assert.equal((await find('q=serum')).status, 403)
    role = 'Marketer'
    for (const bad of ['q=', 'q=' + 'a'.repeat(101), 'q=a&platform=blog', 'q=a&period=2y', 'q=a&region=kr', 'q=a&sort=x', 'q=a&minViews=-1', 'q=a&minViews=1e9']) assert.equal((await find(bad)).status, 422, bad)
    assert.equal(calls.length, 0)
    const done = await find('q=' + encodeURIComponent('수분 세럼') + '&platform=tiktok&region=JP&minViews=0')
    assert.deepEqual([done.status, (await done.json()).data.unavailable, calls[0].url], [200, 'YouTube API 키가 설정되지 않았습니다.', CONTENTFLOW_ORIGIN + '/unified/bridge/reference-search?' + new URLSearchParams({ platform: 'tiktok', q: '수분 세럼', period: '', region: 'JP', sort: '', minViews: '0' })])
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('레퍼런스 리믹스: 조회는 보기 권한, 만들기는 작성 권한과 형식 검증을 거친다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 79).toString('base64') }, code = 'cfu_' + 'x'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { remix: { itemId: 9 }, remixes: [] } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = body => fetch(base + '/unified/references/remix', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const good = { referenceId: 4, template: 'commentary', rightsBasis: 'owned_upload', rightsCertified: true, platform: 'instagram', topic: ' 세럼 ' }
  try {
    assert.equal((await fetch(base + '/unified/references/remix?brandId=7&referenceId=4')).status, 200)
    assert.equal(calls.pop().url, CONTENTFLOW_ORIGIN + '/unified/bridge/references/4/remix')
    assert.equal((await post(good)).status, 403)
    role = 'Marketer'
    for (const bad of [{ ...good, referenceId: 'x' }, { ...good, template: 'a b' }, { ...good, rightsBasis: 'Owned' }, { ...good, platform: 'blog' }, { ...good, rightsCertified: 'yes' }, { ...good, evidenceUrl: 'http://a' }]) assert.equal((await post(bad)).status, 422, JSON.stringify(bad))
    assert.equal(calls.length, 0)
    assert.equal((await post(good)).status, 200)
    assert.deepEqual([calls[0].url, JSON.parse(calls[0].options.body)], [CONTENTFLOW_ORIGIN + '/unified/bridge/references/4/remix', { template: 'commentary', rightsBasis: 'owned_upload', rightsCertified: true, platform: 'instagram', topic: '세럼', ctaKeyword: '', evidenceNote: '', evidenceUrl: '' }])
    reply = { status: 409, body: { detail: '사용 근거가 확인되지 않아 만들지 않았습니다. 확인 체크와 증빙을 다시 봐주세요.' } }
    const refused = await post({ ...good, rightsCertified: false })
    assert.deepEqual([refused.status, /사용 근거가 확인되지 않아/.test((await refused.json()).message)], [409, true])
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('네이버 블로그 수동 발행과 키워드 추천: 작성 권한과 주소·입력 검증을 거친다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 83).toString('base64') }, code = 'cfu_' + 'n'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { state: 'ready' } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = (path, body) => fetch(base + '/unified/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const bridge = CONTENTFLOW_ORIGIN + '/unified/bridge/'
  try {
    assert.equal((await fetch(base + '/unified/drafts/naver?brandId=7&itemId=12')).status, 200)
    assert.deepEqual([calls[0].url, calls[0].options.method], [bridge + 'drafts/12/naver', 'GET'])
    for (const [path, body] of [['drafts/naver/ready', { itemId: 12 }], ['drafts/naver/published', { itemId: 12, url: 'https://blog.naver.com/brand/1' }], ['keywords', { topic: '수분 세럼', market: '한국' }]]) assert.equal((await post(path, body)).status, 403, path)
    role = 'Marketer'; calls.length = 0
    for (const bad of ['http://blog.naver.com/brand/1', 'https://blog.naver.com.evil.test/a', 'https://example.com/a', 'https://blog.naver.com/', 'https://blog.naver.com/a b']) assert.equal((await post('drafts/naver/published', { itemId: 12, url: bad })).status, 422, bad)
    for (const bad of [{ topic: 'a', market: '한국' }, { topic: '수분 세럼', market: '화성' }, { market: '한국' }]) assert.equal((await post('keywords', bad)).status, 422, JSON.stringify(bad))
    assert.equal((await post('drafts/naver/ready', { itemId: 'x' })).status, 422)
    assert.equal(calls.length, 0)
    assert.equal((await post('drafts/naver/ready', { itemId: 12 })).status, 200)
    assert.equal((await post('drafts/naver/published', { itemId: 12, url: ' https://m.blog.naver.com/brand/223 ' })).status, 200)
    assert.equal((await post('keywords', { topic: ' 수분 세럼 ', market: '일본' })).status, 200)
    assert.deepEqual(calls.map(c => [c.url.replace(bridge, ''), c.options.method, JSON.parse(c.options.body)]), [['drafts/12/naver/ready', 'POST', {}], ['drafts/12/naver/published', 'POST', { url: 'https://m.blog.naver.com/brand/223' }], ['keywords', 'POST', { topic: '수분 세럼', market: '일본' }]])
    reply = { status: 502, body: { detail: 'AI API 키가 필요합니다.' } }
    assert.equal((await (await post('keywords', { topic: '수분 세럼', market: '한국' })).json()).message, 'AI API 키가 필요합니다.')
    reply = { status: 409, body: { detail: '이미 발행 완료로 기록된 글입니다.' } }
    assert.equal((await (await post('drafts/naver/ready', { itemId: 12 })).json()).message, '이미 발행 완료로 기록된 글입니다.')
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('시장별 성과: 보기 권한으로 연결된 브랜드의 집계만 읽는다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 89).toString('base64') }, code = 'cfu_' + 'm'.repeat(43), calls = []
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role: 'Analyst' }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify({ available: false }), { status: 200, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  try {
    const done = await fetch(base + '/unified/report/markets?brandId=7')
    assert.deepEqual([done.status, (await done.json()).data, calls[0].url, calls[0].options.method], [200, { available: false }, CONTENTFLOW_ORIGIN + '/unified/bridge/report-markets', 'GET'])
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('빠른 분석: 작성 권한 팀원만, 붙여 넣은 내용을 검증해 전달한다', async () => {
  const app = express(); app.use(express.json({ limit: '1mb' }))
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 97).toString('base64') }, code = 'cfu_' + 'a'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { kind: 'shortform', rows: [] } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = body => fetch(base + '/unified/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const body = '세럼을 반쪽만 바르고 비교합니다. 결과를 보여줍니다.'
  try {
    assert.equal((await post({ kind: 'shortform', text: body })).status, 403)
    role = 'Marketer'
    for (const bad of [{ kind: 'video', text: body }, { kind: 'image', text: '짧음' }, { kind: 'article' }, { kind: 'article', text: 'a'.repeat(20001) }]) assert.equal((await post(bad)).status, 422, JSON.stringify(bad).slice(0, 50))
    assert.equal(calls.length, 0)
    assert.equal((await post({ kind: 'shortform', title: ' 반쪽 ', text: ' ' + body + ' ' })).status, 200)
    assert.deepEqual([calls[0].url, JSON.parse(calls[0].options.body)], [CONTENTFLOW_ORIGIN + '/unified/bridge/analyze', { kind: 'shortform', title: '반쪽', text: body }])
    reply = { status: 502, body: { detail: '분석 실패: AI API 키가 필요합니다.' } }
    assert.equal((await (await post({ kind: 'image', text: body })).json()).message, '분석 실패: AI API 키가 필요합니다.')
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('채널 계정 연결: 목록은 보기 권한, 연결·재동의 주소는 작성 권한 팀원에게만 검증해서 준다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 98).toString('base64') }, code = 'cfu_' + 'b'.repeat(43), calls = []
  const ticket = '/unified/enter?ticket=cft_' + 'e'.repeat(43)
  let role = 'Analyst', reply = { status: 200, body: { loginAllowed: true, platforms: [], accounts: [] } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = body => fetch(base + '/unified/accounts/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  try {
    const list = await fetch(base + '/unified/accounts/connect?brandId=7')
    assert.deepEqual([list.status, calls[0].url, calls[0].options.method], [200, CONTENTFLOW_ORIGIN + '/unified/bridge/account-connect', 'GET'])
    assert.equal((await post({ platform: 'youtube' })).status, 403)
    role = 'Marketer'
    for (const bad of [{}, { platform: 'You Tube' }, { platform: 'a'.repeat(21) }, { accountId: 'x', feature: 'publish' }, { accountId: 3 }, { accountId: 3, feature: '../x' }]) assert.equal((await post(bad)).status, 422, JSON.stringify(bad))
    assert.equal(calls.length, 1)
    reply = { status: 200, body: { url: ticket } }
    const fresh = await post({ platform: 'youtube' })
    assert.deepEqual([fresh.status, (await fresh.json()).data.url, JSON.parse(calls[1].options.body)], [200, CONTENTFLOW_ORIGIN + ticket, { platform: 'youtube' }])
    await post({ accountId: '3', feature: 'publish', platform: 'ignored' })
    assert.deepEqual(JSON.parse(calls[2].options.body), { accountId: 3, feature: 'publish' })
    // An address from the other side that is not a one-time entry is never handed to the browser.
    reply = { status: 200, body: { url: 'https://evil.example' + ticket } }
    assert.equal((await post({ platform: 'youtube' })).status, 502)
    reply = { status: 409, body: { detail: 'TikTok 로그인이 아직 서비스에 설정되지 않았습니다.' } }
    const refused = await post({ platform: 'tiktok' })
    assert.deepEqual([refused.status, (await refused.json()).message], [409, 'TikTok 로그인이 아직 서비스에 설정되지 않았습니다.'])
    reply = { status: 404, body: {} }
    assert.equal((await (await post({ accountId: 9, feature: 'publish' })).json()).message, '채널 계정을 찾을 수 없습니다. 목록을 새로고침해주세요.')
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('빠른 분석 본문 불러오기: 작성 권한 팀원만, https 공개 주소만 제작 서버에 넘긴다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 99).toString('base64') }, code = 'cfu_' + 'c'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { title: '제목', text: '본문 '.repeat(10), truncated: false, extra: 'x' } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = url => fetch(base + '/unified/analyze/page', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, url }) })
  try {
    assert.equal((await post('https://example.com/a')).status, 403)
    role = 'Marketer'
    for (const bad of ['http://example.com/a', 'https://u:p@example.com/a', 'https://example.com:8443/a', 'javascript:alert(1)', 'example.com', 7, 'https://example.com/' + 'a'.repeat(2000)]) assert.equal((await post(bad)).status, 422, String(bad).slice(0, 40))
    assert.equal(calls.length, 0)
    const ok = await post(' https://example.com/글?a=1&b=2 ')
    assert.deepEqual([ok.status, (await ok.json()).data], [200, { title: '제목', text: '본문 '.repeat(10), truncated: false }])
    assert.deepEqual([calls[0].url, calls[0].options.method], [CONTENTFLOW_ORIGIN + '/unified/bridge/page-text?url=' + encodeURIComponent('https://example.com/%EA%B8%80?a=1&b=2'), 'GET'])
    reply = { status: 502, body: { detail: 'x' } }
    assert.match((await (await post('https://example.com/a')).json()).message, /본문을 읽지 못했습니다/)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('자동 응답 단계 편집: 조회는 보기 권한, 저장·연결 테스트는 작성 권한과 단계 형식 검증을 거친다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 100).toString('base64') }, code = 'cfu_' + 'd'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { steps: [], editable: true } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = (path, body) => fetch(base + '/unified/flows/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const steps = [{ type: 'comment_reply', variants: ['확인했어요', 'DM 드렸어요'], extra: 1 }, { type: 'follow_gate', followUrl: 'https://www.instagram.com/brand/', requestMessage: '팔로우 부탁드려요' }, { type: 'delay', seconds: 5 }, { type: 'dm_text', variants: ['쿠폰입니다'] }]
  try {
    const read = await fetch(base + '/unified/flows/steps?brandId=7&flowId=5')
    assert.deepEqual([read.status, calls[0].url, calls[0].options.method], [200, CONTENTFLOW_ORIGIN + '/unified/bridge/flows/5/steps', 'GET'])
    assert.equal((await fetch(base + '/unified/flows/steps?brandId=7&flowId=x')).status, 422)
    assert.equal((await post('steps', { flowId: 5, name: '규칙', steps })).status, 403)
    assert.equal((await post('test', { flowId: 5 })).status, 403)
    role = 'Marketer'
    for (const bad of [{ steps: [] }, { steps: 'x' }, { steps: Array(7).fill(steps[2]) }, { steps: [{ type: 'condition' }] }, { steps: [{ type: 'delay', seconds: '5' }] }, { steps: [{ type: 'dm_text', variants: Array(6).fill('a') }] }, { steps: [{ type: 'dm_text', variants: ['a'.repeat(2001)] }] }, { steps, name: ' ' }, { steps, flowId: undefined }])
      assert.equal((await post('steps', { flowId: 5, name: '규칙', ...bad })).status, 422, JSON.stringify(bad).slice(0, 60))
    assert.equal(calls.length, 1)
    assert.equal((await post('steps', { flowId: '5', name: '팔로우 이벤트', keyword: '쿠폰', steps })).status, 200)
    assert.deepEqual([calls[1].url, JSON.parse(calls[1].options.body)], [CONTENTFLOW_ORIGIN + '/unified/bridge/flow-steps', { name: '팔로우 이벤트', keyword: '쿠폰', steps: [{ type: 'comment_reply', variants: ['확인했어요', 'DM 드렸어요'] }, steps[1], steps[2], steps[3]], flowId: 5 }])
    await post('steps', { accountId: 10, name: '새 규칙', steps: [steps[3]] })
    const branch = { type: 'condition', branches: [{ keyword: '가격', action: 'dm_text', variants: ['가격표입니다'], extra: 1 }, { action: 'comment_reply', variants: ['문의주세요'] }] }
    for (const bad of [{ type: 'condition' }, { type: 'condition', branches: [] }, { type: 'condition', branches: [{ keyword: '가', action: 'delay', variants: ['a'] }] }, { type: 'condition', branches: [{ keyword: 'a'.repeat(61), action: 'dm_text', variants: ['a'] }] }, { type: 'condition', branches: Array(7).fill(branch.branches[0]) }])
      assert.equal((await post('steps', { flowId: 5, name: '분기', steps: [bad] })).status, 422, JSON.stringify(bad).slice(0, 60))
    const before = calls.length
    assert.equal((await post('steps', { flowId: 5, name: '분기', steps: [steps[0], branch] })).status, 200)
    assert.deepEqual([calls.length, JSON.parse(calls.at(-1).options.body).steps[1]], [before + 1, { type: 'condition', branches: [{ keyword: '가격', action: 'dm_text', variants: ['가격표입니다'] }, { keyword: '', action: 'comment_reply', variants: ['문의주세요'] }] }])
    assert.equal(JSON.parse(calls[2].options.body).accountId, 10)
    reply = { status: 409, body: { detail: '조건 분기가 들어간 규칙은 여기서 저장하지 않습니다.' } }
    assert.equal((await (await post('steps', { flowId: 7, name: '분기', steps: [steps[3]] })).json()).message, '조건 분기가 들어간 규칙은 여기서 저장하지 않습니다.')
    reply = { status: 200, body: { passed: true, results: [] } }
    assert.equal((await post('test', { flowId: 5 })).status, 200)
    assert.deepEqual([calls.at(-1).url, calls.at(-1).options.method], [CONTENTFLOW_ORIGIN + '/unified/bridge/flows/5/test', 'POST'])
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('채널 계정 해제와 WordPress 연결: 작성 권한 팀원만, 비밀번호는 응답에 돌려주지 않는다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 101).toString('base64') }, code = 'cfu_' + 'e'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { id: 4, name: '블로그', active: true, appPassword: 'leak' } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = (path, body) => fetch(base + '/unified/accounts/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const site = { name: ' 블로그 ', siteUrl: 'https://blog.example.com', username: 'editor', appPassword: 'abcd efgh' }
  try {
    assert.equal((await post('wordpress', site)).status, 403); assert.equal((await post('disconnect', { accountId: 3 })).status, 403)
    role = 'Marketer'
    for (const bad of [{ siteUrl: 'http://blog.example.com' }, { siteUrl: 'https://a b' }, { appPassword: '' }, { username: 'a|b' }, { name: 'a'.repeat(81) }]) assert.equal((await post('wordpress', { ...site, ...bad })).status, 422, JSON.stringify(bad))
    assert.equal((await post('disconnect', { accountId: 'x' })).status, 422)
    assert.equal(calls.length, 0)
    const saved = await post('wordpress', site)
    assert.deepEqual([saved.status, (await saved.json()).data], [200, { id: 4, name: '블로그', active: true }])
    assert.deepEqual([calls[0].url, JSON.parse(calls[0].options.body)], [CONTENTFLOW_ORIGIN + '/unified/bridge/account-wordpress', { ...site, name: '블로그' }])
    reply = { status: 409, body: { detail: 'WordPress에 로그인하지 못했습니다.' } }
    assert.equal((await (await post('wordpress', site)).json()).message, 'WordPress에 로그인하지 못했습니다.')
    reply = { status: 200, body: { id: 3, active: false } }
    assert.equal((await post('disconnect', { accountId: 3 })).status, 200)
    assert.deepEqual([calls.at(-1).url, calls.at(-1).options.method], [CONTENTFLOW_ORIGIN + '/unified/bridge/accounts/3/disconnect', 'POST'])
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('Metricool 자동 업로드: 조회는 보기 권한, 설정·실행은 작성 권한이며 토큰은 검증 후 그대로 넘긴다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 102).toString('base64') }, code = 'cfu_' + 'f'.repeat(43), calls = []
  let role = 'Analyst', reply = { status: 200, body: { configs: [] } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [{ id: 1, metadata: { actorId: 'manager-1', encryptedConnection: seal({ code }, env) } }], error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const post = (path, body) => fetch(base + '/unified/metricool/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  const config = { name: ' 뷰티 ', token: ' metricool-token-1 ', metricoolBrandId: '123', folderId: 'folder_A-1', subfolderKeyword: '', networks: ['instagram'], tone: '친근한', language: '한국어', mediaType: 'video', delayHours: 2 }
  try {
    reply = { status: 200, body: { review: 2, posts: 5, comment: '3', dm: -1, extra: 9 } }
    assert.deepEqual((await (await fetch(base + '/unified/counts?brandId=7')).json()).data, { review: 2, posts: 5, comment: null, dm: null })
    assert.equal(calls.pop().url, CONTENTFLOW_ORIGIN + '/unified/bridge/counts'); reply = { status: 200, body: { configs: [] } }
    const list = await fetch(base + '/unified/metricool?brandId=7')
    assert.deepEqual([list.status, calls[0].url], [200, CONTENTFLOW_ORIGIN + '/unified/bridge/metricool'])
    for (const [path, body] of [['save', config], ['brands', { token: config.token }], ['run', { configId: 3 }], ['delete', { configId: 3 }], ['toggle', { configId: 3, active: true }]]) assert.equal((await post(path, body)).status, 403, path)
    role = 'Marketer'
    for (const bad of [{ token: 'short' }, { name: ' ' }, { metricoolBrandId: 'abc' }, { folderId: '' }, { folderId: 'a/b' }, { networks: [] }, { networks: ['wordpress'] }, { delayHours: 0 }, { delayHours: 1.5 }, { tone: 7 }]) assert.equal((await post('save', { ...config, ...bad })).status, 422, JSON.stringify(bad))
    assert.equal((await post('toggle', { configId: 3, active: 'yes' })).status, 422); assert.equal((await post('run', { configId: 'x' })).status, 422); assert.equal((await post('brands', { token: 'x' })).status, 422)
    assert.equal(calls.length, 1)
    reply = { status: 200, body: { config: { id: 3 } } }
    assert.equal((await post('save', config)).status, 200)
    assert.deepEqual([calls[1].url, JSON.parse(calls[1].options.body)], [CONTENTFLOW_ORIGIN + '/unified/bridge/metricool', { ...config, name: '뷰티', token: 'metricool-token-1', keywords: '', customPrompt: '' }])
    await post('toggle', { configId: 3, active: true }); assert.deepEqual([calls[2].url, JSON.parse(calls[2].options.body)], [CONTENTFLOW_ORIGIN + '/unified/bridge/metricool/3/toggle', { active: true }])
    await post('run', { configId: 3 }); assert.equal(calls[3].url, CONTENTFLOW_ORIGIN + '/unified/bridge/metricool/3/run')
    reply = { status: 200, body: { brands: [{ id: 123, label: '우리', secret: 'x' }] } }
    assert.deepEqual((await (await post('brands', { token: config.token })).json()).data, { brands: [{ id: '123', label: '우리' }] })
    reply = { status: 409, body: { detail: '이 브랜드에 Google Drive가 연결돼 있지 않습니다.' } }
    assert.equal((await (await post('toggle', { configId: 3, active: true })).json()).message, '이 브랜드에 Google Drive가 연결돼 있지 않습니다.')
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})

test('연결 자동 발급: 서버 키가 있고 Owner·Admin일 때만 제작 브랜드를 고르거나 만들어 연결을 저장한다', async () => {
  const app = express(); app.use(express.json())
  const env = { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 103).toString('base64') }, code = 'cfu_' + 'g'.repeat(43), calls = [], rows = []
  let role = 'Manager', issue = { status: 200, body: { code, brandId: 4, brand: '우리 브랜드' } }
  const q = { select() { return this }, eq() { return this }, order() { return this }, async limit() { return { data: [], error: null } }, async insert(row) { rows.push(row); return { error: null } } }
  createUnifiedContent({ app, env, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => ({ from: () => q }), authorizeBrand: async () => ({ brand: { name: ' 우리 브랜드 ' }, campaigns: [] }),
    fetchImpl: async (url, options) => { calls.push({ url, options }); const reply = url.endsWith('/provision/brands') ? { status: 200, body: { brands: [{ id: 4, name: '우리 브랜드', extra: 1 }] } } : url.endsWith('/provision/connections') ? issue : { status: 200, body: { brandId: 4, brandName: '우리 브랜드', expiresAt: '2027-03-01' } }
      return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } }) } })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
  const list = async () => (await (await fetch(base + '/unified/provision?brandId=7')).json()).data
  const post = body => fetch(base + '/unified/provision', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  try {
    role = 'Owner'
    assert.deepEqual(await list(), { available: false, configured: false }); assert.equal((await post({ targetBrandId: 4 })).status, 409)
    env.CONTENTFLOW_PROVISION_KEY = 'short'; assert.equal((await list()).available, false)
    env.CONTENTFLOW_PROVISION_KEY = 'p'.repeat(40); role = 'Manager'
    assert.deepEqual(await list(), { available: false, configured: true }); assert.equal((await post({ targetBrandId: 4 })).status, 403)
    assert.equal(calls.length, 0)
    role = 'Admin'
    assert.deepEqual(await list(), { available: true, configured: true, brands: [{ id: 4, name: '우리 브랜드' }] })
    assert.deepEqual([calls[0].url, calls[0].options.headers['X-Provision-Key']], [CONTENTFLOW_ORIGIN + '/unified/provision/brands', 'p'.repeat(40)])
    for (const bad of [{}, { targetBrandId: '4' }, { targetBrandId: 0 }, { targetBrandId: 4, permissions: [] }, { createBrand: 'yes' }]) assert.equal((await post(bad)).status, 422, JSON.stringify(bad))
    assert.equal(calls.length, 1)
    const done = await post({ targetBrandId: 4, permissions: { allowGenerate: true, allowPublish: 'yes', other: true } })
    assert.deepEqual([done.status, (await done.json()).data], [200, { connected: true, brandName: '우리 브랜드', expiresAt: '2027-03-01' }])
    assert.deepEqual(JSON.parse(calls[1].options.body), { brandId: 4, allowGenerate: true, allowPublish: false, allowPublishNow: false, allowMessages: false, allowLogin: false })
    assert.deepEqual([calls[2].url, calls[2].options.headers.Authorization, calls[2].options.headers['X-Provision-Key']], [CONTENTFLOW_ORIGIN + '/unified/bridge/status', 'Bearer ' + code, undefined])
    assert.equal(rows.length, 1); assert.equal(rows[0].metadata.brandId, '7'); assert.ok(!JSON.stringify(rows[0]).includes(code))
    await post({ createBrand: true }); assert.equal(JSON.parse(calls[3].options.body).newBrandName, '우리 브랜드')
    issue = { status: 409, body: { detail: '같은 이름의 제작 브랜드가 이미 있습니다.' } }
    const taken = await post({ createBrand: true }); assert.deepEqual([taken.status, (await taken.json()).message], [409, '같은 이름의 제작 브랜드가 이미 있습니다.'])
    for (const [status, word] of [[404, '꺼져'], [401, '서로 다릅니다'], [500, '발급하지 못했습니다']]) { issue = { status, body: { detail: 'secret detail' } }; const failed = await post({ targetBrandId: 4 }); const message = (await failed.json()).message; assert.equal(failed.status, 502); assert.ok(message.includes(word) && !message.includes('secret'), message) }
    issue = { status: 200, body: { code: 'not-a-code' } }; assert.equal((await post({ targetBrandId: 4 })).status, 502)
    assert.equal(rows.length, 2)
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
})
