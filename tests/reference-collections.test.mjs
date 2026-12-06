import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createReferenceCollections, matchesCollectionTopic } from '../server/referenceCollections.js'
import { collectionCriteria, qualifyReference, referenceKey, attachCollectionReferences } from '../shared/referenceCollection.js'
import { getCampaignGuideReferences, guideEvidenceAppendix } from '../src/campaignGuideEvidence.js'
import { campaignGenerationInput } from '../shared/campaignGenerationInput.js'
import { referenceSeed } from '../server/referenceSeed.js'
import { preserveSelectedReferenceEvidence } from '../server/referenceEvidence.js'
const user = { id: 'staff', role: 'Marketer' }, input = { topics: '요리', countries: ['KR'], platforms: ['TikTok'], target: 2, minViews: 500000 }
const date = Date.parse('2026-12-06T00:00:00Z')
const raw = (id = '1234567890') => ({ title: '요리 레시피', description: '실제 음식 조리 요약', platform: 'TikTok', url: `https://www.tiktok.com/@chef/video/${id}`, country: 'KR', views: 800000, duration: 60, collectedAt: '2026-12-05T01:00:00Z', countryBasis: '외부 국가 분류', source: '외부 측정', channel: 'chef' })
function memory() {
  const data = new Map(); let id = 0
  const copy = x => structuredClone(x)
  return { data, async create(metadata) { const r = { id: String(++id), metadata: copy(metadata) }; data.set(r.id, r); return copy(r) }, async read(id) { return copy(data.get(String(id))) }, async list(user) { return copy([...data.values()].filter(r => ['Owner', 'Admin'].includes(user.role) || r.metadata.actorId === user.id)) }, async swap(row, metadata) { const current = data.get(String(row.id)); if (JSON.stringify(current.metadata) !== JSON.stringify(row.metadata)) return null; const next = { ...current, metadata: copy(metadata) }; data.set(row.id, next); return copy(next) } }
}
const service = (store, options = {}) => createReferenceCollections({ store, search: async () => [], now: () => date, schedule: () => {}, ...options })
test('수집 기준 검증은 잘못된 입력·과도한 목표를 거부한다', () => {
  for (const patch of [{ topics: '' }, { target: 1001 }, { minViews: NaN }, { countries: {} }, { platforms: ['Unknown'] }]) assert.throws(() => collectionCriteria({ ...input, ...patch }), e => e.status === 400)
  assert.deepEqual(collectionCriteria(input).topics, ['요리'])
})
test('동일 영상의 URL 변형을 중복으로 정규화하고 위장 URL을 거부한다', () => {
  assert.equal(referenceKey('https://youtu.be/abcdefghijk'), referenceKey('https://www.youtube.com/watch?v=abcdefghijk&t=3'))
  assert.equal(referenceKey('https://www.tiktok.com/@chef/video/123/'), 'tiktok:123')
  assert.equal(referenceKey('https://www.instagram.com.evil.test/reel/ABC/'), '')
  assert.equal(referenceKey('http://instagram.com/reel/ABC/'), '')
})
test('미확인 조회수·길이·국가·다른 플랫폼은 목표 수에 포함하지 않는다', () => {
  const c = collectionCriteria(input)
  for (const patch of [{ views: null }, { views: 499999 }, { duration: null }, { duration: 181 }, { countryBasis: '' }, { country: 'JP' }, { url: 'https://www.instagram.com/reel/ABCD/' }]) assert.equal(qualifyReference({ ...raw(), ...patch }, c, date), null)
  assert.ok(qualifyReference(raw(), c, date))
})
test('한도 중단은 커서를 보존하며 서버 재생성 후 재개해도 중복 저장하지 않는다', async () => {
  const store = memory(); let calls = 0
  const jobs = service(store, { seed: [raw()], search: async () => { calls++; throw Object.assign(new Error('quota'), { status: 429 }) } })
  const created = await jobs.start(user, input); await jobs.run(created.id)
  const blocked = await jobs.read(user, created.id)
  assert.equal(blocked.state, 'blocked'); assert.equal(blocked.cursor, 0); assert.equal(blocked.total, 1); assert.ok(blocked.resumable)
  const restarted = service(store, { search: async () => { calls++; return [raw(), raw('2222222222')] } })
  await restarted.control(user, created.id, 'resume'); await restarted.run(created.id)
  const end = await restarted.read(user, created.id)
  assert.equal(end.state, 'completed'); assert.equal(end.total, 2); assert.equal(end.duplicates, 1); assert.equal(calls, 2)
})
test('요청 도중 중단은 현재 검색 결과를 체크포인트하고 다음 검색 전에 멈춘다', async () => {
  const store = memory(); let finish, started
  const signal = new Promise(r => { started = r }), pending = new Promise(r => { finish = r })
  const jobs = service(store, { search: async () => { started(); return pending } })
  const created = await jobs.start(user, input), running = jobs.run(created.id)
  await signal; await jobs.control(user, created.id, 'pause')
  await assert.rejects(jobs.control(user, created.id, 'resume'), e => e.status === 409)
  finish([raw()]); await running
  const paused = await jobs.read(user, created.id)
  assert.equal(paused.state, 'paused'); assert.equal(paused.total, 1); assert.equal(paused.cursor, 1); assert.equal(paused.resumable, true)
})
test('동일 작업을 두 worker가 동시에 실행해도 CAS 임대는 하나만 검색하게 한다', async () => {
  const store = memory(); let calls = 0
  const a = service(store, { search: async () => { calls++; return [raw(), raw('2222222222')] } }), b = service(store, { search: async () => { calls++; return [] } })
  const created = await a.start(user, input)
  await Promise.all([a.run(created.id), b.run(created.id)])
  assert.equal(calls, 1); assert.equal((await a.read(user, created.id)).total, 2)
})
test('결과 소진은 목표 달성으로 표시하지 않고 같은 조건 재개를 막는다', async () => {
  const store = memory(), jobs = service(store)
  const j = await jobs.start(user, input); await jobs.run(j.id)
  const done = await jobs.read(user, j.id)
  assert.equal(done.state, 'needs_more_sources'); assert.equal(done.total, 0); assert.equal(done.resumable, false)
  await assert.rejects(jobs.control(user, j.id, 'resume'), e => e.status === 409)
})
test('다른 팀원 작업과 Client 계정 접근을 거부하고 결과 원문은 진행 API에 노출하지 않는다', async () => {
  const store = memory(), jobs = service(store, { seed: [raw()] })
  const j = await jobs.start(user, input)
  assert.equal(j.records, undefined)
  await assert.rejects(jobs.read({ id: 'other', role: 'Marketer' }, j.id), e => e.status === 403)
  await assert.rejects(jobs.library({ id: 'client', role: 'Client' }), e => e.status === 403)
  assert.deepEqual(await jobs.list({ id: 'other', role: 'Marketer' }), [])
})
test('검증 자료 재사용과 페이지 필터는 일치하고 중복 수량을 만들지 않는다', async () => {
  const store = memory(), seed = Array.from({ length: 25 }, (_, i) => raw(String(1000000000 + i))), jobs = service(store, { seed: [...seed, seed[0]] })
  const page = await jobs.library(user, { platform: 'TikTok', page: 2 })
  assert.equal(page.total, 25); assert.equal(page.items.length, 5)
  assert.equal((await jobs.library(user, { platform: 'Instagram' })).total, 0)
  assert.equal(matchesCollectionTopic(raw(), ['뷰티']), false)
})
test('최근 진행 목록 20개를 넘어선 이전 작업의 자료도 라이브러리에서 유지한다', async () => {
  const store = memory(), jobs = service(store)
  const old = await jobs.start(user, input), row = store.data.get(old.id)
  row.metadata.records = [qualifyReference(raw(), collectionCriteria(input), date)]
  store.list = async () => []
  store.scan = async after => Number(after) === 0 ? [structuredClone(row)] : []
  assert.equal((await jobs.library(user)).total, 1)
})
test('선택한 레퍼런스의 원본·조회수·분류 한계가 전략 입력과 가이드 근거에 이어진다', () => {
  const ref = qualifyReference(raw(), collectionCriteria(input), date)
  const campaign = attachCollectionReferences({ id: 1, guideReferences: [] }, [ref])
  const strategy = campaignGenerationInput(campaign)
  const guideRefs = getCampaignGuideReferences(campaign)
  assert.equal(strategy.guideReferences[0].url, ref.url); assert.equal(guideRefs[0].views, 800000)
  const appendix = guideEvidenceAppendix(guideRefs)
  assert.ok(appendix.includes(ref.url)); assert.ok(appendix.includes('800,000')); assert.ok(appendix.includes('잠정 분류'))
  assert.throws(() => attachCollectionReferences(campaign, Array.from({ length: 6 }, (_, i) => ({ ...ref, url: raw(String(i + 3)).url }))), e => e.status === 400)
})
test('모델이 선택 레퍼런스를 누락해도 전략·가이드의 자동 보존 근거에는 모든 원본이 남는다', () => {
  const one = raw(), two = raw('2222222222')
  for (const draft of ['전략에 첫 링크만 포함 '+one.url, '촬영 가이드에 아무 링크도 없음']) {
    const final = preserveSelectedReferenceEvidence(draft, [one, two, one, { url: 'javascript:alert(1)' }])
    assert.ok(final.includes(one.url)); assert.ok(final.includes(two.url)); assert.ok(final.includes('800,000')); assert.ok(final.includes('자동 보존')); assert.ok(!final.includes('javascript:'))
  }
  const japanese = preserveSelectedReferenceEvidence('撮影ガイド', [one], 'ja')
  assert.ok(japanese.includes('選択した参考資料の原本')); assert.ok(!japanese.includes('## 참고 콘텐츠'))
})
test('30일 지난 작업 결과는 읽을 때 DB에서도 삭제되어 재수집이 필요함을 표시한다', async () => {
  const store = memory(), jobs = service(store)
  const created = await jobs.start(user, input), row = store.data.get(created.id)
  row.metadata.records = [{ ...raw(), platform: 'YouTube', collectedAt: '2026-10-01T00:00:00Z' }]
  row.metadata.state = 'completed'
  const result = await jobs.read(user, created.id)
  assert.equal(result.total, 0); assert.equal(result.state, 'blocked'); assert.equal(store.data.get(created.id).metadata.records.length, 0)
})
test('YouTube 공개 메타데이터는 30일 경과 시 라이브러리와 신규 수집에서 제외된다', async () => {
  const old = { ...raw(), platform: 'YouTube', url: 'https://www.youtube.com/shorts/abcdefghijk', collectedAt: '2026-10-01T00:00:00Z' }
  const jobs = service(memory(), { seed: [old] })
  assert.equal((await jobs.library(user)).total, 0)
})
test('이번 조사 자료는 소셜 290개·유튜브 식별자 830개를 포함하며 인증 라우트 뒤에서만 제공한다', async () => {
  assert.equal(referenceSeed.length, 290)
  const all = referenceSeed.map(r => qualifyReference(r, { countries: ['KR', 'JP', 'US'], platforms: ['Instagram', 'TikTok'], minViews: 500000, maxDuration: 180 }, date))
  assert.ok(all.every(Boolean)); assert.equal(new Set(all.map(r => r.key)).size, 290)
  const yt = JSON.parse(await readFile(new URL('../server/data/food-youtube-ids.json', import.meta.url), 'utf8'))
  assert.equal(yt.length, 830); assert.ok(yt.every(id => /^[\w-]{11}$/.test(id)))
  const source = await readFile(new URL('../server/index.js', import.meta.url), 'utf8')
  assert.ok(source.indexOf("app.use('/references/collections', requireWorkspaceAccess)") < source.indexOf("app.get('/references/collections'"))
  assert.ok(source.includes("references: campaign?.guideReferences || []"))
})
