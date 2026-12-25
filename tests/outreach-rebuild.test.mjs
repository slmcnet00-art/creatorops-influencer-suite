import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { keepConfirmedTerms, OPERATOR_CONFIRMED_SOURCE, outreachIsSent, planOutreachRebuild } from '../src/outreachRebuild.js'

test('발송 이후 상태의 건은 재생성 대상에서 빠진다', () => {
  assert.equal(outreachIsSent({ status: '발송 완료' }), true)
  assert.equal(outreachIsSent({ status: '응답' }), true)
  assert.equal(outreachIsSent({ status: '승인 대기', sentAt: '11월 1일' }), true)
  assert.equal(outreachIsSent({ status: '승인 대기' }), false)
  const plan = planOutreachRebuild([{ id: 1, status: '승인 대기', manualEdited: true }, { id: 2, status: '발송 완료', manualEdited: true }, { id: 3, status: '승인 대기' }, { id: 4, status: '승인 대기' }], [1, 2, 3])
  assert.deepEqual(plan, { rebuildIds: [1, 3], skippedSent: 1, manualEdited: 1 })
})

test('운영자가 확정한 금액은 고정 제안 유형 안에서 유지된다', () => {
  const confirmed = { pricingMode: 'fixed_guide', fixedOfferAmountKrw: 700000, guideSource: OPERATOR_CONFIRMED_SOURCE }
  assert.equal(keepConfirmedTerms(confirmed, { pricingMode: 'fixed_guide', fixedOfferAmountKrw: 450000, guideSource: '자동 추정' }).fixedOfferAmountKrw, 700000)
  // Switching to a type without a fixed amount does not carry it over.
  assert.equal(keepConfirmedTerms(confirmed, { pricingMode: 'negotiated', fixedOfferAmountKrw: 0 }).fixedOfferAmountKrw, 0)
  // An automatic estimate is not a confirmation.
  assert.equal(keepConfirmedTerms({ pricingMode: 'fixed_guide', fixedOfferAmountKrw: 300000, guideSource: '자동 추정' }, { pricingMode: 'fixed_guide', fixedOfferAmountKrw: 450000 }).fixedOfferAmountKrw, 450000)
})

test('App: 재생성은 수기 본문 확인을 받고, 금액 적용은 프리셋·채널을 유지한다', () => {
  const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const rebuild = source.slice(source.indexOf('const rebuildOutreachForMessageType'), source.indexOf('const applyMessageTypeToSelectedOutreach'))
  assert.match(rebuild, /outreachIsSent\(item\)\) return item/)
  assert.match(rebuild, /keepConfirmedTerms\(item\.commercialTerms/)
  const bulk = source.slice(source.indexOf('const applyMessageTypeToSelectedOutreach'), source.indexOf('const updateOutreachMessageType'))
  assert.match(bulk, /plan\.manualEdited && !window\.confirm/)
  const single = source.slice(source.indexOf('const updateOutreachMessageType'), source.indexOf('const saveOutreachMessageDraft'))
  assert.match(single, /currentItem\?\.manualEdited && !window\.confirm/)
  const amount = source.slice(source.indexOf('const applyOutreachFixedOfferAmount'), source.indexOf('B급 고정 제안 금액 ${won(amount)} 수동 반영'))
  assert.match(amount, /withContactPreset\(sourceCampaign, item\.templatePreset/)
  assert.match(amount, /item\.channel === 'email' \? 'email' : 'dm'/)
})
