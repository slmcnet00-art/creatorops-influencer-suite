import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildFollowUpItem, followUpEligibility, hasDuplicateSentOutreach, MAX_FOLLOW_UPS, outreachIdempotencyKey } from '../src/outreachFollowUp.js'

const first = { id: 'm1', creatorId: 'c', campaignId: 1, status: '발송 완료', sentAt: '11월 1일', subject: '협업 제안', message: '본문' }

test('OUT-4: 첫 제안과 후속 메일은 서로 다른 발송 키를 쓴다', () => {
  assert.equal(outreachIdempotencyKey(first), '1:c:email')
  assert.equal(outreachIdempotencyKey({ ...first, followUpNumber: 1 }), '1:c:email:followup-1')
  assert.equal(outreachIdempotencyKey({ ...first, followUpNumber: 2 }), '1:c:email:followup-2')
})

test('OUT-4: 같은 단계의 재발송만 중복이고 후속 메일은 중복이 아니다', () => {
  const followUp = buildFollowUpItem(first, { id: 'm2', number: 1, creatorName: '김크리', language: 'ko' })
  assert.equal(hasDuplicateSentOutreach(followUp, [first, followUp]), false)
  assert.equal(hasDuplicateSentOutreach({ id: 'm3', creatorId: 'c', campaignId: 1, status: '승인 대기' }, [first]), true)
  assert.equal(hasDuplicateSentOutreach({ ...followUp, id: 'm4' }, [first, { ...followUp, status: '발송 완료' }]), true)
  assert.equal(hasDuplicateSentOutreach({ id: 'x', creatorId: 'c', campaignId: 2 }, [first]), false)
})

test('OUT-4: 후속 메일 초안은 미발송 상태의 짧은 리마인드다', () => {
  const followUp = buildFollowUpItem(first, { id: 'm2', number: 1, creatorName: '김크리', language: 'ko' })
  assert.equal(followUp.status, '승인 대기')
  assert.equal(followUp.sentAt, '')
  assert.equal(followUp.followUpOf, 'm1')
  assert.equal(followUp.subject, 'Re: 협업 제안')
  assert.match(followUp.message, /김크리님/)
  assert.match(buildFollowUpItem(first, { id: 'm2', number: 1, language: 'en' }).message, /following up/)
  // A second reminder still points at the first proposal and does not stack "Re:".
  const second = buildFollowUpItem({ ...followUp, status: '발송 완료' }, { id: 'm3', number: 2 })
  assert.equal(second.followUpOf, 'm1')
  assert.equal(second.subject, 'Re: 협업 제안')
})

test('OUT-4: 응답·수신 거부·미발송·횟수 초과에는 후속 메일을 만들 수 없다', () => {
  assert.deepEqual(followUpEligibility(first, [first]), { allowed: true, reason: '', number: 1 })
  assert.equal(followUpEligibility({ ...first, status: '승인 대기', sentAt: '' }, []).allowed, false)
  assert.equal(followUpEligibility(first, [first, { id: 'r', creatorId: 'c', campaignId: 1, status: '응답' }]).allowed, false)
  assert.equal(followUpEligibility(first, [first, { id: 'r', creatorId: 'c', campaignId: 1, status: '수신 거부' }]).allowed, false)
  assert.equal(followUpEligibility({ ...first, status: '캠페인 제외' }, [{ ...first, status: '캠페인 제외' }]).allowed, false)
  const pending = { id: 'f1', creatorId: 'c', campaignId: 1, status: '승인 대기', followUpNumber: 1 }
  assert.match(followUpEligibility(first, [first, pending]).reason, /아직 보내지 않은/)
  const sent = Array.from({ length: MAX_FOLLOW_UPS }, (_, index) => ({ id: `f${index}`, creatorId: 'c', campaignId: 1, status: '발송 완료', followUpNumber: index + 1 }))
  assert.equal(followUpEligibility(first, [first, sent[0]]).number, 2)
  assert.equal(followUpEligibility(first, [first, ...sent]).allowed, false)
  // Another campaign's history does not count.
  assert.equal(followUpEligibility(first, [first, { id: 'o', creatorId: 'c', campaignId: 9, status: '응답' }]).allowed, true)
})

test('OUT-4: 발송 요청은 단계별 키를 쓰고 상세 화면에 후속 메일 버튼이 있다', () => {
  const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.match(source, /idempotencyKey: outreachIdempotencyKey\(item\)/)
  assert.match(source, /onClick=\{\(\) => createOutreachFollowUp\(activeOutreachDetail\.id\)\}/)
  assert.ok(!source.includes('function hasDuplicateSentOutreach('))
})
