import assert from 'node:assert/strict'
import test from 'node:test'
import { osOrigin, DEFAULT_OS_ORIGIN } from '../server/osFeedbackCandidates.js'
import { contentflowOrigin, DEFAULT_CONTENTFLOW_ORIGIN, CONTENTFLOW_ORIGIN } from '../shared/contentflowOrigin.js'

test('the engine address can move hosts by setting, and anything unsafe falls back to the default', () => {
  assert.equal(CONTENTFLOW_ORIGIN, DEFAULT_CONTENTFLOW_ORIGIN)
  assert.equal(contentflowOrigin('https://engine.example.run.app'), 'https://engine.example.run.app')
  assert.equal(contentflowOrigin(' https://engine.example.run.app/ '), 'https://engine.example.run.app')
  for (const bad of [undefined, '', 'engine.example.com', 'http://engine.example.com', 'https://user:pw@engine.example.com', 'https://engine.example.com/path', 'https://engine.example.com/?a=1', 'javascript:alert(1)'])
    assert.equal(contentflowOrigin(bad), DEFAULT_CONTENTFLOW_ORIGIN, String(bad))
})

test('the OS address follows the same rule', () => {
  assert.equal(osOrigin('https://os.example.run.app/'), 'https://os.example.run.app')
  for (const bad of [undefined, 'http://os.example.com', 'https://os.example.com/api', 'https://a:b@os.example.com'])
    assert.equal(osOrigin(bad), DEFAULT_OS_ORIGIN, String(bad))
})

test('owned content is for the operating team; advertiser and analyst accounts do not get it', async () => {
  const { canReadOwnedContent } = await import('../src/accessControl.js')
  for (const role of ['Owner', 'Admin', 'Manager', 'Marketer']) assert.equal(canReadOwnedContent(role), true, role)
  for (const role of ['Client', 'Analyst']) assert.equal(canReadOwnedContent(role), false, role)
})
