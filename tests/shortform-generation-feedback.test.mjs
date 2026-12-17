import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizePlanningInput } from '../shared/shortformPlanning.js'

function input() {
  const reference = (url) => ({ url, title: '공개 참고 영상', views: 600000, source: '공개 원본', viewsAsOf: '2026-12-17', observation: '운영자가 확인한 첫 장면' })
  return { duration: 30, goal: 'exposure', brand: { industry: '푸드', product: '간식', target: '직장인', difference: '제품 자료 확인 필요', cta: '댓글에 정보를 남겨주세요.' }, references: { A: reference('https://youtube.com/shorts/abcdefghijk'), B: reference('https://instagram.com/reel/second_reference/') } }
}

test('generation reports the missing fields together and does not ask for already completed fields', () => {
  const value = input()
  value.brand.difference = '  '
  value.brand.cta = ''
  assert.throws(() => normalizePlanningInput(value), error => {
    assert.match(error.message, /차별점.*확정 CTA/)
    assert.doesNotMatch(error.message, /업종|제품·타겟/)
    assert.equal(error.status, 422)
    return true
  })
  value.brand.difference = '제품 자료 확인 필요'
  assert.throws(() => normalizePlanningInput(value), error => /확정 CTA/.test(error.message) && !/차별점/.test(error.message.split('미확인')[0]))
})

test('generation identifies the reference roles requiring observation or explicit draft acknowledgement', () => {
  const value = input()
  value.references.A.observation = ''
  value.references.B.observation = ''
  assert.throws(() => normalizePlanningInput(value), /A·B 레퍼런스.*성과·장면/)
  value.references.A.observation = '첫 장면을 직접 확인함'
  assert.throws(() => normalizePlanningInput(value), /B 레퍼런스.*성과·장면/)
  value.allowUnverified = true
  const normalized = normalizePlanningInput(value)
  assert.equal(normalized.allowUnverified, true)
  assert.equal(normalized.references[1].observation, '')
  assert.equal(normalized.brand.cta, value.brand.cta)
})
