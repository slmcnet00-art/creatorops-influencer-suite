import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
const body = source.slice(source.indexOf('function normalizeWorkspace(saved)'), source.indexOf('function usePersistentState'))

test('저장된 빈 캠페인·크리에이터·추천 목록에 데모 데이터를 되살리지 않는다', () => {
  assert.ok(body.length > 0)
  for (const key of ['campaigns', 'creators', 'recommendations']) {
    assert.ok(!new RegExp(`saved\\?\\.${key}\\?\\.length\\s*\\?`).test(body), `${key} still falls back on empty arrays`)
    assert.match(body, new RegExp(`Array\\.isArray\\(saved\\?\\.${key}\\)`))
  }
})
