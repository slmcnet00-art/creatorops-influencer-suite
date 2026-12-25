import test from 'node:test'
import assert from 'node:assert/strict'
import { parseMoney, moneyOrZero } from '../shared/money.js'
import { getActualSpend } from '../src/performanceMetrics.js'
import { planCampaignBudget } from '../src/campaignBudget.js'

test('금액 파서는 쉼표·소수점·만/억 단위를 해석하고 해석 불가는 null이다', () => {
  assert.equal(parseMoney('500,000'), 500000)
  assert.equal(parseMoney('₩1,200,000원'), 1200000)
  assert.equal(parseMoney('80만'), 800000)
  assert.equal(parseMoney('1.5억'), 150000000)
  assert.equal(parseMoney('31500.5'), 31501)
  assert.equal(parseMoney(42000), 42000)
  assert.equal(parseMoney(''), null)
  assert.equal(parseMoney(null), null)
  assert.equal(parseMoney('협의'), null)
  assert.equal(parseMoney('15%'), null)
  assert.equal(moneyOrZero('협의'), 0)
})

test('쉼표가 든 지급액도 집행액 합계에 들어가고 NaN이 되지 않는다', () => {
  const spend = getActualSpend({ id: 1 }, [{ campaignId: 1, paymentAmount: '500,000' }, { campaignId: 1, paymentAmount: null }], [{ campaignId: '1', actualCost: 20000 }])
  assert.equal(spend, 520000)
})

test('예산 계획은 실제 집행액을 뺀 잔액으로 계산하고 문자열 예산도 읽는다', () => {
  const plan = planCampaignBudget({ id: 1, budget: '30,000,000', spend: 25000000 }, [], [])
  assert.equal(plan.budget, 30000000)
  assert.equal(plan.availableBudget, 5000000)
})

test('App은 예산 계획에 기록된 집행액을 넘기고 지급액 미입력을 0원으로 저장하지 않는다', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.ok(!/planCampaignBudget\(selectedCampaign,/.test(source))
  assert.ok(!/CampaignBudgetPanel campaign=\{(selectedCampaign|activeCampaignForModal)\}/.test(source))
  assert.match(source, /const paymentAmount = parseMoney\(fulfillmentDraft\.paymentAmount\)/)
})
