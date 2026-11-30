import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/backendSync.js', import.meta.url), 'utf8')
function harness() {
  const context = vm.createContext({ WORKSPACE_ID: 'w', Date, Map, Set })
  vm.runInContext(source.slice(source.indexOf('function toNumberOrNull('), source.indexOf('export async function saveCreatorProfileRawSnapshot(')), context)
  const deletes = [], inserts = [], upserts = []
  const db = { from(table) { return {
    delete() { return { eq(key, value) { assert.equal(key, 'workspace_id'); assert.equal(value, 'w'); return this }, contains(key, value) { assert.equal(key, 'metadata'); assert.equal(value.syncSource, 'workspace_snapshot'); return this }, async in(key, ids) { deletes.push({ table, key, ids: Array.from(ids) }); return { error: null } } } },
    async insert(rows) { inserts.push({ table, rows }); return {} },
    async upsert(rows) { upserts.push({ table, rows }); return {} },
  } } }
  return { context, db, deletes, inserts, upserts }
}

test('auxiliary creator tables touch only changed or removed creators, retaining all unrelated rows', async () => {
  const h = harness()
  const previous = { activeBrandId: 'b', creators: [{ id: 1, email: 'one@example.com' }, { id: 2, email: 'two@example.com' }, { id: 3, email: 'three@example.com' }] }
  const next = { ...previous, creators: [{ id: 1, email: 'updated@example.com' }, previous.creators[1]] }
  await h.context.syncCreatorOperationsForWorkspace(h.db, next, previous)
  assert.equal(h.deletes.length, 2)
  assert.ok(h.deletes.every(row => row.key === 'creator_id' && JSON.stringify(row.ids) === '["1","3"]'))
  assert.equal(h.inserts.length, 1)
  assert.equal(h.inserts[0].rows[0].creator_id, '1')
  assert.equal(h.inserts[0].rows[0].contact_value, 'updated@example.com')
})

test('unchanged creators and UTM logs issue no auxiliary writes', async () => {
  const h = harness()
  const workspace = { activeBrandId: 'b', creators: [{ id: 1, email: 'one@example.com' }], utmTrackingLogs: [{ id: 'link', destination: 'https://example.com' }] }
  await h.context.syncCreatorOperationsForWorkspace(h.db, workspace, structuredClone(workspace))
  await h.context.syncUtmTrackingRowsForWorkspace(h.db, workspace, structuredClone(workspace))
  assert.equal(h.deletes.length + h.inserts.length + h.upserts.length, 0)
})

test('UTM synchronization sends only changed logs', async () => {
  const h = harness()
  const before = { utmTrackingLogs: [{ id: 'a', cost: 0 }, { id: 'b', cost: 5 }] }
  await h.context.syncUtmTrackingRowsForWorkspace(h.db, { utmTrackingLogs: [before.utmTrackingLogs[0], { id: 'b', cost: 10 }] }, before)
  assert.equal(h.upserts.length, 1)
  assert.equal(h.upserts[0].rows.length, 1)
  assert.equal(h.upserts[0].rows[0].id, 'b')
})

test('legacy UTM rows keep their original fallback index when other rows are unchanged', async () => {
  const h = harness()
  const first = { cost: 1 }
  await h.context.syncUtmTrackingRowsForWorkspace(h.db, { utmTrackingLogs: [first, { cost: 10 }] }, { utmTrackingLogs: [first, { cost: 5 }] })
  assert.equal(h.upserts[0].rows[0].id, 'utm-campaign-1-1')
})
