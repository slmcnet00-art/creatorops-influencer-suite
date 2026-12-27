import test from 'node:test'
import assert from 'node:assert/strict'
import { buildChannelStrategyPrompt, channelStrategyClaims, channelStrategyForm, normalizeChannelStrategyInput, parseChannelStrategy } from '../shared/channelStrategy.js'

const good = () => ({ persona: '성분을 직접 비교해 보여주는 브랜드 연구원', targetAudience: '선크림만 바르면 눈이 시린 직장인', tone: '담백한 존댓말', contentPillars: ['백탁 비교 — 출근 전 고민 — 손등에 바르면?', '눈 시림 — 원인 궁금 — 왜 시릴까?', '메이크업 전 — 밀림 — 순서 바꾸면?'], series: ['손등 비교 — 15초 비교 — 주 2회', '질문 답변 — 댓글 답 — 주 1회'], hookFormulas: ['질문형 — ○○하면 △△한 사람?', '비교형 — A와 B, 손등에'], fourWeekPlan: [1, 2, 3, 4].map(week => ({ week, focus: '손등 비교', experiment: '훅 A vs B', metric: '3초 유지율' })), shortformPerDay: 9, imagePerWeek: 2, articlePerWeek: 1, commentKeyword: '성분', dmTemplate: '안녕하세요! 성분표를 보내드려요.' })

test('channel strategy input needs product and target, and the prompt forbids paid or invented material', () => {
  assert.throws(() => normalizeChannelStrategyInput({ product: '선크림' }), /대상 고객/)
  const input = normalizeChannelStrategyInput({ product: ' 무기자차  선크림 ', target: '직장인', platform: 'nope', goal: 'nope' })
  assert.deepEqual([input.product, input.platform, input.goal], ['무기자차 선크림', 'instagram', 'awareness'])
  const prompt = buildChannelStrategyPrompt(input)
  assert.match(prompt, /No paid ads, no influencer sponsorship, no fake reviews/); assert.match(prompt, /never invent efficacy/)
})
test('a channel strategy draft is validated, clamped and folded into the saved form', () => {
  const draft = parseChannelStrategy('```json\n' + JSON.stringify(good()) + '\n```')
  assert.equal(draft.shortformPerDay, 3)
  const form = channelStrategyForm(draft, { channelName: '우리 채널', platform: 'youtube' })
  assert.equal(form.platform, 'youtube'); assert.equal(form.contentPillars.split('\n').length, 3)
  assert.match(form.series, /훅 공식: 질문형/); assert.match(form.series, /4주차: 손등 비교 \/ 실험: 훅 A vs B \/ 판단: 3초 유지율/); assert.ok(form.series.length <= 2000)
  const short = good(); short.fourWeekPlan.pop(); assert.throws(() => parseChannelStrategy(JSON.stringify(short)), /4주 계획/)
  const thin = good(); thin.contentPillars = ['하나']; assert.throws(() => parseChannelStrategy(JSON.stringify(thin)), /빠진 항목/)
  assert.throws(() => parseChannelStrategy('not json'), /형식/)
})

test('strategy draft route: writers only, one retry on a malformed answer, nothing sent to the production server', async () => {
  const { default: express } = await import('express'); const { createUnifiedContent } = await import('../server/unifiedContent.js')
  const app = express(); app.use(express.json())
  let role = 'Analyst', answers = [], outbound = 0
  createUnifiedContent({ app, env: {}, workspaceId: 'workspace', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member', role }; next() }, getClient: () => null, authorizeBrand: async () => ({ brand: {}, campaigns: [] }),
    fetchImpl: async () => { outbound++; return new Response('{}') }, generateText: async () => answers.shift() })
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
  const server = app.listen(0); await new Promise(r => server.once('listening', r))
  const post = body => fetch('http://127.0.0.1:' + server.address().port + '/unified/strategies/draft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: 7, ...body }) })
  try {
    assert.equal((await post({ product: '선크림', target: '직장인' })).status, 403)
    role = 'Marketer'
    assert.equal((await post({ product: '선크림' })).status, 422)
    answers = ['not json', JSON.stringify({ ...good(), commentKeyword: '백탁없음' }), JSON.stringify(good())]
    const ok = await post({ product: '선크림', target: '직장인', platform: 'youtube', channelName: '우리 채널' }); assert.equal(ok.status, 200)
    const data = (await ok.json()).data; assert.equal(data.form.channelName, '우리 채널'); assert.equal(data.draft.fourWeekPlan.length, 4); assert.equal(data.draft.commentKeyword, '성분'); assert.deepEqual(data.claimsToCheck, [])
    answers = ['x', 'y']; assert.equal((await post({ product: '선크림', target: '직장인' })).status, 422)
    assert.equal(outbound, 0)
  } finally { server.close() }
})

test('unbacked claims and speaker credentials in a strategy draft are found, and backed wording is not', () => {
  const input = normalizeChannelStrategyInput({ product: '민감 피부용 무기자차 선크림', target: '직장인', differentiator: '백탁이 적은 제형, 무향' })
  const draft = parseChannelStrategy(JSON.stringify({ ...good(), persona: '피부과 전문 지식을 갖춘 뷰티 에디터', commentKeyword: '백탁없음', dmTemplate: '무향이라 민감해도 안심하세요.' }))
  assert.deepEqual(channelStrategyClaims(draft, input).sort(), ['백탁없', '안심하', '에디터', '전문 지식', '피부과'].sort())
  assert.deepEqual(channelStrategyClaims(parseChannelStrategy(JSON.stringify(good())), input), [])
})
