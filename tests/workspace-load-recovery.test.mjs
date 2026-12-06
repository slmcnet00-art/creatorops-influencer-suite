import test from 'node:test'
import assert from 'node:assert/strict'
import { readSnapshotPages, rememberSnapshot, snapshotBaseline } from '../src/snapshotTransport.js'

test('twenty simultaneous screen requests share a 100k-row download bounded to three page requests', async () => {
  const count = 100000
  let manifestCalls = 0, pageCalls = 0, active = 0, peak = 0
  const db = { rpc: async (name, args) => {
    if (name === 'read_workspace_manifest') {
      manifestCalls++
      return { data: { payload: { note: 'retained' }, hashes: { creators: 'all', note: 'note' }, lists: { creators: { count, pages: Array.from({ length: count / 250 }, (_, i) => `page-${i}`) } }, updated_at: 'v1' } }
    }
    pageCalls++; active++; peak = Math.max(peak, active)
    await new Promise(resolve => setImmediate(resolve))
    active--
    return { data: { items: Array.from({ length: 250 }, (_, i) => ({ id: args.p_offset + i })) } }
  } }
  const rows = await Promise.all(Array.from({ length: 20 }, () => readSnapshotPages(db, 'workspace_snapshots', { workspace_id: 'w' })))
  assert.equal(manifestCalls, 1)
  assert.equal(pageCalls, 400)
  assert.equal(peak, 3)
  assert.ok(rows.every(row => row === rows[0]))
  assert.equal(rows[0].payload.creators.length, count)
  assert.equal(rows[0].payload.creators.at(-1).id, count - 1)
})

test('shared network failure preserves the earlier complete baseline and allows a clean retry', async () => {
  let fail = true, manifests = 0
  const db = { rpc: async (name, args) => {
    if (name === 'read_workspace_manifest') { manifests++; return { data: { payload: {}, hashes: { creators: 'new' }, lists: { creators: { count: 1000, pages: ['a', 'b', 'c', 'd'] } }, updated_at: 'v2' } } }
    if (fail && args.p_offset === 500) return { error: { code: 'NETWORK_ERROR' } }
    return { data: { items: Array.from({ length: 250 }, (_, i) => ({ id: args.p_offset + i })) } }
  } }
  rememberSnapshot(db, { workspace_id: 'w' }, { payload: { creators: [{ id: 'old' }] }, updated_at: 'v1' })
  const failures = await Promise.allSettled(Array.from({ length: 20 }, () => readSnapshotPages(db, 'workspace_snapshots', { workspace_id: 'w' })))
  assert.ok(failures.every(item => item.status === 'rejected' && item.reason.code === 'NETWORK_ERROR'))
  assert.equal(snapshotBaseline(db, { workspace_id: 'w' }, 'v2'), undefined)
  assert.equal(snapshotBaseline(db, { workspace_id: 'w' }, 'v1').creators[0].id, 'old')
  fail = false
  const result = await readSnapshotPages(db, 'workspace_snapshots', { workspace_id: 'w' })
  assert.equal(result.payload.creators.length, 1000)
  assert.equal(manifests, 2)
})

test('a version change during incremental pages retries without mixing old and new records', async () => {
  let version = 0
  const db = { rpc: async (name, args) => {
    if (name === 'read_workspace_manifest') {
      version++
      return { data: { payload: {}, hashes: { creators: `hash-${version}` }, lists: { creators: { count: 500, pages: ['one', 'two'] } }, updated_at: `v${version}` } }
    }
    if (version === 1 && args.p_offset === 250) return { data: { status: 'conflict' } }
    return { data: { items: Array.from({ length: 250 }, (_, i) => ({ id: args.p_offset + i, version })) } }
  } }
  const result = await readSnapshotPages(db, 'workspace_snapshots', { workspace_id: 'w' })
  assert.equal(result.updated_at, 'v2')
  assert.equal(result.payload.creators.length, 500)
  assert.ok(result.payload.creators.every(item => item.version === 2))
})
