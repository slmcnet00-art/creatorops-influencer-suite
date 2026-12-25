import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/backendSync.js', import.meta.url), 'utf8')
function harness() {
  const context = vm.createContext({ WORKSPACE_ID: 'w', Date, Map, Set })
  vm.runInContext(source.slice(source.indexOf('function toNumberOrNull('), source.indexOf('export async function saveCreatorProfileRawSnapshot(')), context)
  const deletes = [], inserts = [], upserts = [], order = []
  const state = { nextId: 100, failInsert: false }
  const db = { state, from(table) { return {
    delete() { const filter = {}; return {
      eq(key, value) { assert.equal(key, 'workspace_id'); assert.equal(value, 'w'); return this },
      contains(key, value) { assert.equal(key, 'metadata'); assert.equal(value.syncSource, 'workspace_snapshot'); return this },
      lt(key, value) { assert.equal(key, 'id'); filter.olderThan = value; return this },
      async in(key, ids) { order.push('delete'); deletes.push({ table, key, ids: Array.from(ids), ...filter }); return { error: null } },
    } },
    insert(rows) { return { async select() {
      if (state.failInsert) return { data: null, error: new Error('insert failed') }
      order.push('insert'); inserts.push({ table, rows })
      return { data: rows.map(() => ({ id: state.nextId++ })), error: null }
    } } },
    async upsert(rows) { upserts.push({ table, rows }); return {} },
  } } }
  return { context, db, deletes, inserts, upserts, order }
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

test('SYNC-7: 새 행을 먼저 쓰고 그보다 오래된 행만 지워, 중간 실패 시 기존 행이 남는다', async () => {
  const h = harness()
  const previous = { creators: [{ id: 1, email: 'one@example.com' }] }
  const next = { creators: [{ id: 1, email: 'new@example.com' }] }
  await h.context.syncCreatorOperationsForWorkspace(h.db, next, previous)
  assert.deepEqual(h.order, ['insert', 'delete', 'delete'])
  assert.equal(h.deletes[0].olderThan, 100)
  // Running the same change again writes the same number of rows and again removes only older ones.
  await h.context.syncCreatorOperationsForWorkspace(h.db, next, previous)
  assert.equal(h.inserts[1].rows.length, h.inserts[0].rows.length)
  assert.equal(h.deletes[2].olderThan, 101)

  const failing = harness()
  failing.db.state.failInsert = true
  await assert.rejects(failing.context.syncCreatorOperationsForWorkspace(failing.db, next, previous))
  assert.equal(failing.deletes.length, 0)
})

test('SYNC-7: 브랜드 없는 크리에이터에 저장자의 활성 브랜드를 찍지 않는다', async () => {
  const h = harness()
  await h.context.syncCreatorOperationsForWorkspace(h.db, { activeBrandId: 'b', creators: [{ id: 1, email: 'a@brand.kr' }, { id: 2, brandId: 'x', email: 'b@brand.kr' }] }, null)
  assert.equal(JSON.stringify(Array.from(h.inserts[0].rows, row => row.brand_id)), '[null,"x"]')
})

test('SYNC-7: 앱에서 지운 UTM 로그는 테이블에서도 지운다', async () => {
  const h = harness()
  const result = await h.context.syncUtmTrackingRowsForWorkspace(h.db, { utmTrackingLogs: [{ id: 'a', cost: 0 }] }, { utmTrackingLogs: [{ id: 'a', cost: 0 }, { id: 'b', cost: 5 }] })
  assert.equal(result.removedCount, 1)
  assert.deepEqual(h.deletes.map(row => [row.table, row.key, row.ids]), [['utm_tracking_rows', 'id', ['b']]])
})
