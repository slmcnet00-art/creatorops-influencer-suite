import assert from 'node:assert/strict'
import test from 'node:test'
import { campaignProgress, creatorOutreachState, validContactEmail } from '../shared/campaignProgress.js'

const creators = [{ id: 1, contactEmail: 'a@example.com' }, { id: 2, contactEmail: '' }, { id: 3, contactEmail: 'c@example.com' }]

test('이메일이 없는 후보가 있으면 섭외 단계가 막힘으로 표시되고 원인을 알려준다', () => {
  const result = campaignProgress({ campaign: { id: 9 }, planChosen: true, collaborators: creators, outreach: [{ creatorId: 1, status: '승인 대기' }] })
  assert.equal(result.steps.find((step) => step.id === 'recruit').state, 'blocked')
  assert.match(result.blocked.message, /후보 1명의 이메일/)
  assert.deepEqual(result.todos.map((todo) => todo.id), ['email', 'drafts'])
})

test('이미 발송했거나 확정된 크리에이터는 이메일이 없어도 막힘으로 세지 않는다', () => {
  const result = campaignProgress({ campaign: { id: 9 }, planChosen: true, collaborators: creators, outreach: [{ creatorId: 2, status: '발송 완료' }], recruited: [{ creatorId: 1 }, { creatorId: 3 }] })
  assert.equal(result.blocked, null)
  assert.equal(result.steps.find((step) => step.id === 'recruit').detail, '발송 3 · 확정 2 / 3명')
  // Confirmed creators without a registered upload are the next thing to chase.
  assert.deepEqual(result.todos.map((todo) => todo.id), ['uploads'])
})

test('실행 방식에 따라 단계와 할 일이 달라진다', () => {
  const owned = campaignProgress({ campaign: { id: 9, executionMode: 'owned' }, planChosen: true, owned: { preparing: 1, review: 2, scheduled: 1, published: 0, attention: 1 } })
  assert.deepEqual(owned.steps.map((step) => step.id), ['plan', 'make', 'publish', 'result'])
  assert.equal(owned.steps[1].state, 'blocked')
  assert.deepEqual(owned.todos.map((todo) => todo.id), ['review', 'attention'])
  const influencer = campaignProgress({ campaign: { id: 9 }, owned: { review: 5 } })
  assert.ok(!influencer.todos.some((todo) => todo.id === 'review'))
  assert.deepEqual(influencer.todos.map((todo) => todo.id), ['plan', 'assign'])
  assert.deepEqual(campaignProgress({}), { steps: [], todos: [], blocked: null })
})

test('크리에이터별 섭외 상태와 이메일 형식 확인', () => {
  const context = { outreach: [{ creatorId: 1, status: '발송 완료' }, { creatorId: 3, status: '승인 대기' }], recruited: [] }
  assert.equal(creatorOutreachState(creators[0], context).label, '회신 대기')
  assert.equal(creatorOutreachState(creators[1], context).label, '연락처 없음')
  assert.equal(creatorOutreachState(creators[2], context).label, '발송 전')
  assert.equal(creatorOutreachState(creators[1], { recruited: [{ creatorId: 2 }] }).label, '확정')
  assert.equal(validContactEmail(' a@b.co '), true)
  assert.equal(validContactEmail('a@b'), false)
})

test('홈 요약 카드의 후보·발송·확정·업로드는 저장된 기록 수 그대로다', () => {
  const result = campaignProgress({ campaign: { id: 9 }, planChosen: true, collaborators: creators, outreach: [{ creatorId: 1, status: '발송 완료' }], recruited: [{ creatorId: 2 }], trackedPosts: [{ creatorId: 2, views: 10 }] })
  assert.deepEqual(result.counts, { candidates: creators.length, contacted: 2, confirmed: 1, uploaded: 1 })
})
