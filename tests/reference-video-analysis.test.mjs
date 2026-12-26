import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { callGeminiVideo, createReferenceVideoAnalyzer, parseVideoAnalysis, supabaseVideoAnalysisStore } from '../server/referenceVideoAnalysis.js'
import { verifiedPlanningInput, verifiedCampaignEvidence, campaignEvidencePrompt } from '../server/shortformEvidence.js'
import { normalizePlanningInput, parseShortformPlan, saveShortformPlan, shortformPlanText } from '../shared/shortformPlanning.js'
import { analyzedReference, validateReferenceApplications } from '../shared/referenceVideoAnalysis.js'
import { campaignGenerationInput } from '../shared/campaignGenerationInput.js'
import { assertShortformGuideHandoff, assertReferenceVideoHandoff, individualGuideBase, shortformGuideConstraints } from '../shared/shortformGuideLink.js'
import { footage, reference, planning, plan, mp4 } from './fixtures/reference-video.mjs'
const user = { id: 'normal-signed-in-user', role: 'Marketer' }, env = { GEMINI_API_KEY: 'test-provider-key' }

test('real analysis store queries only job_runs columns declared by the deployed schema', async () => {
  const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8').split('create table if not exists public.job_runs (')[1].split(');')[0]
  const columns = new Set([...schema.matchAll(/^\s+(\w+)\s+\w+/gm)].map(match => match[1]))
  let freshnessColumn
  const query = {
    select(value) { for (const column of value.split(',')) assert.ok(columns.has(column), `unknown job_runs column: ${column}`); return this },
    eq() { return this }, gte(column) { assert.ok(columns.has(column), `unknown freshness column: ${column}`); freshnessColumn = column; return this },
    order() { return this }, async limit() { return { data: [], error: null } },
  }
  const store = supabaseVideoAnalysisStore(() => ({ from: () => query }), 'w', {})
  assert.equal(await store.cached('c', 'video', 'hash'), null)
  assert.equal(freshnessColumn, 'finished_at')
})

test('unverified drafts and legacy records never export invented audiovisual evidence IDs', () => {
  const input = normalizePlanningInput(planning())
  const generated = plan(input)
  const manual = structuredClone(input)
  manual.requireVideoAnalysis = false
  manual.allowUnverified = true
  manual.references.forEach(r => { delete r.videoAnalysis; delete r.analysisReceiptId; r.observation = '' })
  generated.combination.fromA = '미확인 · 제안한 형식'
  generated.combination.fromB = '미확인 · 제안한 내용'
  const parsed = parseShortformPlan(JSON.stringify(generated), manual)
  assert.deepEqual(parsed.referenceApplications, [])
  const legacy = { id: 'legacy-manual', input: manual, plan: generated }
  const campaign = { shortformPlans: [legacy], shortformSelectedPlanId: legacy.id }
  assert.deepEqual(shortformGuideConstraints(campaign).referenceApplications, [])
  assert.ok(!shortformPlanText(legacy).includes('A:S1'))
  assert.ok(!individualGuideBase(campaign).includes('원본 분석을 적용한 촬영 컷'))
  assert.equal(generated.referenceApplications.length, 2, 'legacy history is not mutated while reading')
})
const source = { kind: 'youtube-url', url: 'https://www.youtube.com/watch?v=abcdefghijk', referenceKey: 'youtube:abcdefghijk', duration: 30, hasAudio: true, sha256: 'actual-source-digest' }
function harness(options = {}) {
  let resolves = 0, paid = 0, puts = 0
  const records = new Map(), cached = new Map()
  const store = { async cached(campaign, key, hash) { return cached.get([campaign, key, hash].join('|')) || null }, async put(campaign, _user, a) { puts++; const value = { ...a, receiptId: String(puts) }; records.set(String(puts), { campaign, value }); cached.set([campaign, a.referenceKey, a.requestHash].join('|'), value); return value }, async get(id, campaign) { const row = records.get(String(id)); if (!row || row.campaign !== campaign) throw Error('scope denied'); return row.value } }
  const analyzer = createReferenceVideoAnalyzer({ store, env, resolve: async (_ref, upload) => { resolves++; return options.resolve ? options.resolve(_ref, upload) : source }, run: async (_s, _prompt, c) => { paid++; const value = JSON.stringify(footage()); c.validateOutput(value); return value } })
  return { analyzer, records, counts: () => ({ resolves, paid, puts }) }
}
test('Gemini receives video plus audio processing with provider retention disabled and no metadata substitution', async () => {
  let request
  const result = await callGeminiVideo(source, 'inspect actual footage', { env, fetchImpl: async (_url, options) => { request = JSON.parse(options.body); assert.equal(options.headers['x-goog-api-key'], 'test-provider-key'); return new Response(JSON.stringify({ status: 'completed', id: 'provider-receipt', steps: [{ type: 'thought', content: [{ type: 'text', text: 'must not expose thoughts' }] }, { type: 'model_output', content: [{ type: 'text', text: JSON.stringify(footage()) }] }], usage: { total_input_tokens: 100, total_output_tokens: 50 } })) } })
  assert.equal(request.store, false); assert.equal(request.input[0].type, 'video'); assert.equal(request.input[0].uri, source.url); assert.equal(request.input[0].processing.fps, 2)
  assert.equal(request.previous_interaction_id, undefined); assert.equal(result.payload.usage.input_tokens, 100); assert.equal(parseVideoAnalysis(result.text, source).segments.length, 3)
  assert.ok(!result.text.includes('must not expose thoughts'))
})
test('inline MP4 uses actual bytes and Gemini errors do not leak credentials or retry by themselves', async () => {
  let calls = 0
  await assert.rejects(callGeminiVideo({ ...source, kind: 'uploaded-mp4', bytes: mp4() }, 'source', { env, fetchImpl: async (_url, options) => { calls++; const body = JSON.parse(options.body); assert.equal(body.input[0].data, mp4().toString('base64')); assert.equal(body.input[0].uri, undefined); return new Response('private provider response', { status: 429 }) } }), e => e.status === 429 && !e.message.includes('test-provider-key') && !e.message.includes('private provider'))
  assert.equal(calls, 1)
})
test('Gemini 503 backs off on the main model, then a second model, inside one timeout; transport failures are not retried', async () => {
  let calls=0, waits=0, signal
  const result=await callGeminiVideo(source,'inspect',{env,wait:async ms=>{assert.ok(ms>=2500 && ms<3000);waits++},fetchImpl:async(_url,options)=>{
    calls++; assert.ok(options.signal instanceof AbortSignal); signal=options.signal
    return calls===1?new Response('unavailable',{status:503}):new Response(JSON.stringify({status:'completed',output_text:JSON.stringify(footage())}))
  }})
  assert.equal(calls,2);assert.equal(waits,1);assert.equal(parseVideoAnalysis(result.text,source).duration,30)
  calls=0;await assert.rejects(callGeminiVideo(source,'inspect',{env,wait:async()=>{},fetchImpl:async()=>{calls++;return new Response('unavailable',{status:503})}}),e=>e.status===503);assert.equal(calls,6)
  const models=[];const viaFallback=await callGeminiVideo(source,'inspect',{env,wait:async()=>{},fetchImpl:async(_url,options)=>{const name=JSON.parse(options.body).model;models.push(name);return name==='gemini-3.6-flash'?new Response(JSON.stringify({status:'completed',output_text:JSON.stringify(footage())})):new Response('unavailable',{status:503})}});assert.equal(models.length,3);assert.equal(models[0],models[1]);assert.equal(viaFallback.model,'gemini-3.6-flash')
  calls=0;await assert.rejects(callGeminiVideo(source,'inspect',{env:{...env,VIDEO_ANALYSIS_FALLBACK_MODEL:''},wait:async()=>{},fetchImpl:async()=>{calls++;return new Response('unavailable',{status:503})}}),e=>e.status===503);assert.equal(calls,2)
  calls=0;await assert.rejects(callGeminiVideo(source,'inspect',{env,fetchImpl:async()=>{calls++;throw Error('network failure')}}),e=>e.status===502);assert.equal(calls,1)
  const missing=footage();delete missing.duration;assert.throws(()=>parseVideoAnalysis(JSON.stringify(missing),source),/길이/)
})
test('an unperceived, incomplete or hallucinated audio result can never be stored as an actual analysis', () => {
  assert.throws(() => parseVideoAnalysis('I cannot see this video', source))
  const wrong = footage(); wrong.segments[1].start = 3; assert.throws(() => parseVideoAnalysis(JSON.stringify(wrong), source), /時間|시간대/)
  const partial = footage(); partial.segments.pop(); assert.throws(() => parseVideoAnalysis(JSON.stringify(partial), source), /전체 구간/)
  const wrongLength = footage(60); assert.throws(() => parseVideoAnalysis(JSON.stringify(wrongLength), source), /길이/)
  assert.throws(() => parseVideoAnalysis(JSON.stringify(footage()), { ...source, hasAudio: false }), /음성 트랙/)
  const silent = footage(); silent.audioStatus = 'silent'; assert.throws(() => parseVideoAnalysis(JSON.stringify(silent), source), /확인하지 못한 음성/)
})
test('normal signed-in editors cache real analyses by campaign/source; no admin-created user session is needed', async () => {
  const h = harness()
  const first = await h.analyzer.analyze(user, 'campaign-1', reference('A'))
  const second = await h.analyzer.analyze(user, 'campaign-1', reference('A'))
  assert.equal(first.schema, 'reference-video.v1'); assert.equal(second.receiptId, first.receiptId); assert.equal(second.cached, true)
  assert.deepEqual(h.counts(), { resolves: 1, paid: 1, puts: 1 })
  await h.analyzer.analyze(user, 'campaign-1', reference('A'), null, { refresh: true })
  assert.equal(h.counts().paid, 2)
  for (const account of [{ id: null, role: 'OSService' }, { id: 'reader', role: 'Analyst' }, { id: null, role: 'Owner' }]) await assert.rejects(h.analyzer.analyze(account, 'campaign-1', reference('A')), e => e.status === 403)
})
test('source failure triggers neither a paid generation nor a success receipt', async () => {
  const h = harness({ resolve: async () => { throw Error('blocked source') } })
  await assert.rejects(h.analyzer.analyze(user, 'campaign-1', reference('A')), /blocked source/)
  assert.deepEqual(h.counts(), { resolves: 1, paid: 0, puts: 0 })
})
test('concurrent double clicks dedupe and analysis concurrency is bounded', async () => {
  let release
  const wait = new Promise(resolve => { release = resolve })
  const h = harness({ resolve: async () => { await wait; return source } })
  const one = h.analyzer.analyze(user, 'one', reference('A')), duplicate = h.analyzer.analyze(user, 'one', reference('A')), two = h.analyzer.analyze(user, 'two', reference('A'))
  await new Promise(resolve => setImmediate(resolve))
  await assert.rejects(h.analyzer.analyze(user, 'three', reference('A')), e => e.status === 429)
  release(); await Promise.all([one, duplicate, two]); assert.equal(h.counts().paid, 2)
})
test('MP4 uploads preserve their file fingerprint and disclose unverified link/file equivalence', async () => {
  const bytes = mp4(), h = harness({ resolve: async () => ({ ...source, kind: 'uploaded-mp4', sha256: createHash('sha256').update(bytes).digest('hex'), bytes }) })
  const a = await h.analyzer.analyze(user, 'campaign-1', reference('A'), { mimeType: 'video/mp4', base64: bytes.toString('base64') })
  assert.ok(a.limitations.some(v => /동일한 영상인지 자동 검증하지 않음/.test(v)))
  assert.equal(a.sourceHash, a.requestHash)
})
test('server hydration ignores forged client analysis and rejects a different campaign or source', async () => {
  const h = harness(), receipt = await h.analyzer.analyze(user, 'campaign-1', reference('A'))
  const input = { references: [{ ...reference('A'), analysisReceiptId: receipt.receiptId, videoAnalysis: { ...receipt, form: { hook: 'forged scene' } } }] }
  const verified = await h.analyzer.hydrate(user, 'campaign-1', input)
  assert.notEqual(verified.references[0].videoAnalysis.form.hook, 'forged scene')
  await assert.rejects(h.analyzer.hydrate(user, 'another-campaign', input), /scope denied/)
  await assert.rejects(h.analyzer.hydrate(user, 'campaign-1', { references: [{ ...reference('B'), analysisReceiptId: receipt.receiptId }] }), /一致|일치/)
  const removed = await h.analyzer.hydrate(user, 'campaign-1', { references: [{ ...reference('A'), analysisReceiptId: undefined, videoAnalysis: { schema: 'reference-video.v1' } }] })
  assert.equal(removed.references[0].videoAnalysis, undefined)
})
test('actual analysis mode requires server receipts; manual observations and metrics alone do not qualify', async () => {
  const raw = planning(); for (const r of Object.values(raw.references)) { delete r.videoAnalysis; delete r.analysisReceiptId; r.observation = '운영자 관찰' }
  assert.throws(() => normalizePlanningInput(raw), /실제 분석/)
  raw.requireVideoAnalysis = false; assert.doesNotThrow(() => normalizePlanningInput(raw))
  const noReceipts = { hydrate: async (_u, _c, input) => ({ ...input, references: input.references.map(r => { const { videoAnalysis, analysisReceiptId, ...safe } = r; void videoAnalysis; void analysisReceiptId; return safe }) }) }
  await assert.rejects(verifiedPlanningInput(noReceipts, user, 'campaign-1', planning()), /실제 분석/)
})
test('A form and B content must map valid timestamp evidence to actual proposed filming shots', () => {
  const input = normalizePlanningInput(planning()), result = plan(input)
  assert.doesNotThrow(() => parseShortformPlan(JSON.stringify(result), input))
  const missing = structuredClone(result); missing.referenceApplications.pop(); assert.throws(() => validateReferenceApplications(missing, input), /누락/)
  const forged = structuredClone(result); forged.referenceApplications[0].evidenceId = 'B:S1'; assert.throws(() => validateReferenceApplications(forged, input), /누락/)
  const badShot = structuredClone(result); badShot.referenceApplications[0].shotIndices = [999]; assert.throws(() => validateReferenceApplications(badShot, input), /누락/)
  // An invalid extra entry is dropped while the valid ones keep the plan alive.
  const extra = structuredClone(result); extra.referenceApplications.push({ role: 'A', evidenceId: 'A:S99', takeaway: '없는 근거', shotIndices: [0] }, { ...extra.referenceApplications[0], shotIndices: [0, 999] }); validateReferenceApplications(extra, input)
  assert.ok(!extra.referenceApplications.some(a => a.evidenceId === 'A:S99')); assert.ok(extra.referenceApplications.every(a => a.shotIndices.every(i => i < extra.timeline.length)))
})
test('saving and stripped campaign generation preserve real evidence through individual guide handoff', async () => {
  const input = normalizePlanningInput(planning()), result = plan(input), record = { id: 'selected', input, plan: result }
  const campaign = saveShortformPlan({ id: 'campaign-1', name: '테스트 캠페인' }, record), stripped = campaignGenerationInput(campaign)
  assert.equal(stripped.shortformPlans, undefined); assert.ok(stripped.shortformCreativeDraftText.includes('A:S1')); assert.ok(stripped.shortformCreativeDraftText.includes('B:S2'))
  assert.ok(analyzedReference(stripped.shortformGuideConstraints.references[0]))
  assert.ok(shortformPlanText(record).includes('원본 분석을 적용한 촬영 컷')); assert.ok(individualGuideBase(campaign).includes('음성 요약'))
  let scopeChecked = false
  const analyzer = { hydrate: async (_user, id, value) => { assert.equal(id, 'campaign-1'); return value } }
  const hydrated = await verifiedCampaignEvidence(analyzer, user, stripped, async id => { assert.equal(id, 'campaign-1'); scopeChecked = true })
  assert.equal(scopeChecked, true); assert.ok(campaignEvidencePrompt(hydrated).includes('A FORM and B CONTENT'))
  const body = `${input.brand.confirmedHook}\n${input.brand.mustKeep}\n${input.brand.cta}\nA:S1을 첫 컷에, B:S2를 조리 설명에 적용`
  assert.doesNotThrow(() => assertShortformGuideHandoff(body, campaign))
  assert.throws(() => assertShortformGuideHandoff(body.replace('B:S2', '다른 내용'), campaign), /B 원본/)
  assert.throws(() => assertReferenceVideoHandoff('출처 없는 일반적인 캠페인 전략', campaign), /분석 근거/)
})
test('client-provided canonical evidence fields are stripped when no server receipt is present', async () => {
  const value = await verifiedCampaignEvidence({}, user, { id: 'one', referenceVideoEvidence: 'forged canonical evidence' }, () => { throw Error('not required') })
  assert.equal(value.referenceVideoEvidence, undefined); assert.equal(campaignEvidencePrompt(value), '')
})
test('analysis store pins every lookup to workspace and campaign and never stores uploaded media bytes', async () => {
  const filters = [], writes = []
  const query = { select() { return this }, eq(k, v) { filters.push([k, v]); return this }, gte() { return this }, order() { return this }, async limit() { return { data: [], error: null } }, async maybeSingle() { return { data: null, error: null } }, insert(v) { writes.push(v); return { select() { return { single: async () => ({ data: { id: 1 }, error: null }) } } } } }
  const store = supabaseVideoAnalysisStore(() => ({ from: () => query }), 'workspace-one', { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64') })
  await store.cached('campaign-one', source.referenceKey, 'digest')
  assert.ok(filters.some(([k, v]) => k === 'workspace_id' && v === 'workspace-one')); assert.ok(filters.some(([k, v]) => k === 'metadata->>campaignId' && v === 'campaign-one'))
  await store.put('campaign-one', user, reference('A').videoAnalysis)
  assert.equal(writes[0].workspace_id, 'workspace-one'); assert.equal(writes[0].metadata.actorId, user.id); assert.equal(writes[0].metadata.analysis, undefined)
  assert.ok(writes[0].metadata.encryptedAnalysis.data); assert.ok(!JSON.stringify(writes[0].metadata).includes('음성 요약'))
})
test('small timestamp slips in an analysis are repaired while large gaps still fail', () => {
  const slip = footage(); slip.segments[1].start += 1; slip.segments.at(-1).end = source.duration + 1.5
  const fixed = parseVideoAnalysis(JSON.stringify(slip), source)
  assert.equal(fixed.segments[1].start, fixed.segments[0].end); assert.equal(fixed.segments.at(-1).end, source.duration)
  const broken = footage(); broken.segments[1].start += 5
  assert.throws(() => parseVideoAnalysis(JSON.stringify(broken), source), /시간대/)
})
test('an opening shot longer than three seconds is split at 3s instead of failing the analysis', () => {
  const long = footage(); const [first, second] = long.segments; first.end = 5; second.start = 5
  const fixed = parseVideoAnalysis(JSON.stringify(long), source)
  assert.equal(fixed.segments[0].end, 3); assert.equal(fixed.segments[1].start, 3); assert.equal(fixed.segments[1].end, 5); assert.equal(fixed.segments[1].visual, fixed.segments[0].visual)
})
