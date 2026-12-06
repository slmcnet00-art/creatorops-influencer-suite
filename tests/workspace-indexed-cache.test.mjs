import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

function cacheHarness({ fail = false, legacy } = {}) {
  const stored = new Map(), removed = [], writes = []
  let openCalls = 0
  const db = { transaction() {
    const tx = { objectStore() { return {
      get(key) { const req = {}; queueMicrotask(() => { req.result = stored.get(key); req.onsuccess() }); return req },
      put(value, key) { writes.push(key); queueMicrotask(() => { if (fail) { tx.error = new Error('quota'); tx.onerror() } else { stored.set(key, structuredClone(value)); tx.oncomplete() } }) },
    } } }
    return tx
  } }
  const context = vm.createContext({ Promise, Map, Error, indexedDB: { open() { openCalls++; const req = {}; queueMicrotask(() => { req.result = db; req.onsuccess() }); return req } }, localStorage: { getItem: () => legacy, removeItem: key => removed.push(key) } })
  const source = readFileSync(new URL('../src/workspaceCache.js', import.meta.url), 'utf8').replaceAll('export ', '')
  vm.runInContext(source, context)
  context.initialWorkspaceCache = vm.runInContext('initialWorkspaceCache', context)
  return { context, stored, removed, writes, opens: () => openCalls }
}

test('legacy cache migrates only after IndexedDB commit; large data survives a new load', async () => {
  const h = cacheHarness({ legacy: JSON.stringify({ creators: [{ id: 'legacy' }] }) })
  await h.context.prepareWorkspaceCache('workspace')
  assert.equal(h.context.initialWorkspaceCache('workspace').creators[0].id, 'legacy')
  assert.equal(h.removed.length, 0)
  const big = { creators: [{ id: 1, note: 'x'.repeat(6 * 1024 * 1024) }] }
  await h.context.persistWorkspaceCache('workspace', big)
  assert.equal(h.stored.get('workspace').creators[0].note.length, big.creators[0].note.length)
  assert.deepEqual(h.removed, ['workspace'])
  await h.context.prepareWorkspaceCache('workspace')
  assert.equal(h.context.initialWorkspaceCache('workspace').creators[0].id, 1)
  assert.equal(h.opens(), 1)
})

test('failed transaction preserves old cache and reports failure to the UI', async () => {
  const h = cacheHarness({ fail: true, legacy: '{"retained":true}' })
  await h.context.prepareWorkspaceCache('workspace')
  await assert.rejects(h.context.persistWorkspaceCache('workspace', { changed: true }), /quota/)
  assert.equal(h.removed.length, 0)
  assert.equal(h.context.initialWorkspaceCache('workspace').retained, true)
})

test('overlapping writes serialize and retain the newest workspace', async () => {
  const h = cacheHarness()
  await Promise.all([h.context.persistWorkspaceCache('workspace', { version: 1 }), h.context.persistWorkspaceCache('workspace', { version: 2 })])
  assert.equal(h.stored.get('workspace').version, 2)
})
