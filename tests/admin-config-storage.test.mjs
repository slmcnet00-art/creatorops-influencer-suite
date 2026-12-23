import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { adminConfigForWorkspace, policiesForWorkspace, policyMissingAttachmentText, stripAttachmentText } from '../src/adminConfigStorage.js'

test('MISC-11: 워크스페이스 사본에는 첨부 본문 없이 메타데이터만 남는다', () => {
  const policies = [{ id: 'campaign-strategy', systemPrompt: 'p', attachments: [{ id: 'a', name: 'guide.txt', size: 10, text: 'x'.repeat(120000) }] }, { id: 'content-guide' }]
  const stored = adminConfigForWorkspace({ policies, automations: [1], source: 'server' })
  assert.ok(JSON.stringify(stored).length < 1000)
  assert.deepEqual(stored.policies[0].attachments[0], { id: 'a', name: 'guide.txt', size: 10, textOmitted: true, textLength: 120000 })
  assert.equal(stored.policies[0].systemPrompt, 'p')
  assert.deepEqual(stored.automations, [1])
  // Stripping twice changes nothing, and the original objects are untouched.
  assert.deepEqual(policiesForWorkspace(stored.policies), stored.policies)
  assert.equal(policies[0].attachments[0].text.length, 120000)
  assert.deepEqual(stripAttachmentText({ id: 'b' }), { id: 'b' })
})

test('MISC-11: 본문이 빠진 정책은 서버에 저장하지 못하게 막는다', () => {
  assert.equal(policyMissingAttachmentText({ attachments: [{ id: 'a', textOmitted: true }] }), true)
  assert.equal(policyMissingAttachmentText({ attachments: [{ id: 'a', text: 'body' }] }), false)
  assert.equal(policyMissingAttachmentText({}), false)
  const consoleSource = readFileSync(new URL('../src/AdminConsole.jsx', import.meta.url), 'utf8')
  const save = consoleSource.slice(consoleSource.indexOf('const savePolicyToServer'), consoleSource.indexOf('const handleFiles'))
  assert.ok(save.indexOf('policyMissingAttachmentText(nextPolicy)') > 0 && save.indexOf('policyMissingAttachmentText(nextPolicy)') < save.indexOf("method: 'PUT'"))
  assert.ok(!/onUpdateAdminConfig\?\.\(\{[^}]*policies: nextPolicies,/s.test(consoleSource))
})
