import assert from 'node:assert/strict'
import test from 'node:test'
import { operatorMessage } from '../src/apiErrorCopy.js'

test('운영자가 만나는 서버 오류는 해야 할 일로 안내된다', () => {
  assert.match(operatorMessage('An active administrator creator-recommendation policy is required.'), /관리자 화면에서 정책을 '활성'/)
  assert.match(operatorMessage('This campaign has reached its daily outreach limit of 50 messages (Asia/Seoul).'), /하루 발송 한도 50건/)
  assert.match(operatorMessage('LLM Ops encryption is not configured.'), /LLM_OPS_ENCRYPTION_KEY/)
  assert.equal(operatorMessage('quota exceeded'), '')
  assert.equal(operatorMessage(undefined), '')
})
