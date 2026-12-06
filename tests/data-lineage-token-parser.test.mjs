import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
const source = readFileSync(new URL('../scripts/verify-data-lineage.mjs', import.meta.url), 'utf8')
const context = vm.createContext({})
vm.runInContext(source.slice(source.indexOf('function collectTokens('), source.indexOf('function collectRawCatalogIds(')), context)
test('lineage checks distinguish category prefix predicates from actual references', () => {
  const text = `definition.id.startsWith('MET-OPS') ? 'internal' : 'external'; const metric = 'MET-OPS-001';`
  assert.deepEqual(Array.from(context.collectTokens(text, 'MET')), ['MET-OPS-001'])
})
test('a real missing reference is still reported, even when the same text is used as a prefix', () => {
  const text = `definition.id.startsWith('MET-OPS'); const incorrectReference = 'MET-OPS'; const missing = 'MET-MISSING-999';`
  assert.deepEqual(Array.from(context.collectTokens(text, 'MET')), ['MET-OPS', 'MET-MISSING-999'])
})
