import assert from 'node:assert/strict'
import test from 'node:test'
import { contentflowOrigin, DEFAULT_CONTENTFLOW_ORIGIN, CONTENTFLOW_ORIGIN } from '../shared/contentflowOrigin.js'

test('the engine address can move hosts by setting, and anything unsafe falls back to the default', () => {
  assert.equal(CONTENTFLOW_ORIGIN, DEFAULT_CONTENTFLOW_ORIGIN)
  assert.equal(contentflowOrigin('https://engine.example.run.app'), 'https://engine.example.run.app')
  assert.equal(contentflowOrigin(' https://engine.example.run.app/ '), 'https://engine.example.run.app')
  for (const bad of [undefined, '', 'engine.example.com', 'http://engine.example.com', 'https://user:pw@engine.example.com', 'https://engine.example.com/path', 'https://engine.example.com/?a=1', 'javascript:alert(1)'])
    assert.equal(contentflowOrigin(bad), DEFAULT_CONTENTFLOW_ORIGIN, String(bad))
})
