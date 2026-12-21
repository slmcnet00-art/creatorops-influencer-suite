import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'

function harness({ user = 'owner', visible = true, readError, version = 'v1' } = {}) {
  const cached = { payload: { creators: [{ id: 'cached' }] }, updated_at: 'v1', cacheKey: '["owner","w",null]' }
  const diskReads = [], queries = [], rpcCalls = [], diskWrites = []
  const context = vm.createContext({ WeakMap, Map, Set, JSON, Array, Object, Promise, Error, Number, Math, indexedDB: {},
    readCloudSnapshotCache: async key => { diskReads.push(key); return key === cached.cacheKey ? cached : undefined },
    writeCloudSnapshotCache: async (key, row) => { diskWrites.push({ key, row }) },
  })
  const source = readFileSync(new URL('../src/snapshotTransport.js', import.meta.url), 'utf8').replace(/^\uFEFF?import .*\r?\n/gm, '').replaceAll('export ', '')
  vm.runInContext(source, context)
  const db = {
    auth: { getSession: async () => ({ data: { session: { user: { id: user } } } }) },
    from(table) { return { select(columns) { queries.push({ table, columns }); return this }, eq() { return this }, async maybeSingle() { return { data: visible ? { updated_at: version } : null, error: readError } } } },
    async rpc(name) { rpcCalls.push(name); return { data: { payload: { creators: [{ id: 'fresh' }] }, hashes: { creators: 'new' }, lists: {}, updated_at: 'v2' } } },
  }
  return { context, db, diskReads, queries, rpcCalls, diskWrites }
}

test('same-user warm reload validates RLS metadata then returns the cache without any payload download', async () => {
  const h = harness()
  const row = await h.context.readSnapshotPages(h.db, 'workspace_snapshots', { workspace_id: 'w' })
  assert.equal(row.payload.creators[0].id, 'cached')
  assert.equal(h.queries.length, 1)
  assert.equal(h.queries[0].columns, 'updated_at')
  assert.equal(h.rpcCalls.length, 0)
})

test('another user cannot reuse an earlier user cloud cache', async () => {
  const h = harness({ user: 'new-user' })
  const row = await h.context.readSnapshotPages(h.db, 'workspace_snapshots', { workspace_id: 'w' })
  assert.equal(row.payload.creators[0].id, 'fresh')
  assert.equal(h.diskReads[0], '["new-user","w",null]')
  assert.equal(h.rpcCalls[0], 'read_workspace_manifest')
})

test('revoked access and metadata errors never show the old cloud cache', async () => {
  const h = harness({ visible: false })
  assert.equal(await h.context.readSnapshotPages(h.db, 'workspace_snapshots', { workspace_id: 'w' }), null)
  assert.equal(h.rpcCalls.length, 0)
  const denied = harness({ readError: { code: '42501' } })
  await assert.rejects(denied.context.readSnapshotPages(denied.db, 'workspace_snapshots', { workspace_id: 'w' }), error => error.code === '42501')
})

test('outdated cached version fetches current data instead of accepting the old cache', async () => {
  const h = harness({ version: 'v2' })
  const row = await h.context.readSnapshotPages(h.db, 'workspace_snapshots', { workspace_id: 'w' })
  assert.equal(row.updated_at, 'v2')
  assert.equal(row.payload.creators[0].id, 'fresh')
  assert.ok(h.diskWrites.length > 0)
})
