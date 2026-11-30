import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { snapshotDelta, readSnapshotPages, rememberSnapshot, saveSnapshotDelta } from '../src/snapshotTransport.js'
import { listPage } from '../src/listPage.js'

const keys = { workspace_id: 'w' }
test('one edited creator sends one record, without sending unchanged IDs or unrelated sections', async () => {
  const previous = { creators: Array.from({ length: 7000 }, (_, id) => ({ id, name: `creator ${id}`, followers: 10 })), campaigns: [{ id: 'campaign' }] }
  const next = structuredClone(previous)
  next.creators[100].followers = 20
  const delta = snapshotDelta(previous, next)
  assert.deepEqual(delta, { set: {}, remove: [], arrays: { creators: { upsert: [next.creators[100]], remove: [] } } })
  assert.ok(JSON.stringify(delta).length < JSON.stringify(next).length / 1000)
  let request
  const db = { rpc: async (name, args) => { request = { name, args }; return { data: { status: 'saved', updated_at: 'v2' } } } }
  rememberSnapshot(db, keys, { payload: previous, updated_at: 'v1' })
  const result = await saveSnapshotDelta(db, keys, next, 'v1')
  assert.equal(result.status, 'saved')
  assert.equal(request.args.p_expected, 'v1')
  assert.deepEqual(request.args.p_delta, delta)
})

test('delta preserves deletes, reorder, numeric IDs, nulls, unkeyed lists and missing fields', () => {
  const before = { creators: [{ id: 1 }, { id: 2 }], ids: [1, 2], count: 9, gone: true }
  const after = { creators: [{ id: 3 }, { id: 2, followers: null }], ids: [2], count: 0 }
  assert.deepEqual(snapshotDelta(before, after), {
    set: { ids: [2], count: 0 }, remove: ['gone'],
    arrays: { creators: { upsert: after.creators, remove: ['1'], order: ['3', '2'] } },
  })
  assert.deepEqual(snapshotDelta({ creators: [{ id: 1 }, { id: '1' }] }, { creators: [{ id: 1 }] }).set.creators, [{ id: 1 }])
})

test('unchanged snapshot does not write; conflicts never silently retry or overwrite', async () => {
  let calls = 0
  const db = { rpc: async () => { calls++; return { data: { status: 'conflict', updated_at: 'v2' } } } }
  const payload = { creators: [{ id: 1 }] }
  rememberSnapshot(db, keys, { payload, updated_at: 'v1' })
  assert.equal((await saveSnapshotDelta(db, keys, payload, 'v1')).status, 'saved')
  assert.equal(calls, 0)
  assert.equal((await saveSnapshotDelta(db, keys, { creators: [] }, 'v1')).status, 'conflict')
  assert.equal(calls, 1)
})

test('unknown baseline uses legacy CAS; RPC permission errors never fall back to a full write', async () => {
  const db = { rpc: async () => ({ error: { code: '42501', message: 'denied' } }) }
  assert.equal(await saveSnapshotDelta(db, keys, {}, 'absent'), null)
  rememberSnapshot(db, keys, { payload: { note: 'old' }, updated_at: 'v1' })
  await assert.rejects(saveSnapshotDelta(db, keys, { note: 'new' }, 'v1'), error => error.code === '42501')
})

test('paged network reads reconstruct all 7135 records in order, with at most three requests in flight', async () => {
  const creators = Array.from({ length: 7135 }, (_, id) => ({ id }))
  let inFlight = 0, peak = 0, pages = 0
  const db = { rpc: async (name, args) => {
    if (name === 'read_workspace_manifest') return { error: { code: 'PGRST202' } }
    if (!args.p_section) return { data: { payload: { note: 'retained', campaigns: [] }, arrays: { creators: creators.length }, updated_at: 'v1' } }
    inFlight++; peak = Math.max(peak, inFlight); pages++
    await new Promise(resolve => setTimeout(resolve, 1))
    inFlight--
    assert.equal(args.p_expected, 'v1')
    assert.ok(args.p_limit <= 250)
    return { data: { items: creators.slice(args.p_offset, args.p_offset + args.p_limit) } }
  } }
  const result = await readSnapshotPages(db, 'workspace_snapshots', keys)
  assert.deepEqual(result.payload.creators, creators)
  assert.equal(result.payload.note, 'retained')
  assert.equal(pages, 29)
  assert.equal(peak, 3)
})

test('version change during pagination discards partial data and retries from a new header', async () => {
  let headers = 0
  const db = { rpc: async (name, args) => {
    if (name === 'read_workspace_manifest') return { error: { code: 'PGRST202' } }
    if (!args.p_section) return { data: { payload: {}, arrays: { creators: 251 }, updated_at: `v${++headers}` } }
    if (headers === 1) return { data: { status: 'conflict' } }
    return { data: { items: Array.from({ length: Math.min(250, 251 - args.p_offset) }, (_, i) => ({ id: args.p_offset + i, version: headers })) } }
  } }
  const result = await readSnapshotPages(db, 'workspace_snapshots', keys)
  assert.equal(result.updated_at, 'v2')
  assert.equal(result.payload.creators.length, 251)
  assert.ok(result.payload.creators.every(item => item.version === 2))
})

test('missing pages fail closed and never cache a partial list as a writable baseline', async () => {
  const db = { rpc: async (name, args) => name === 'read_workspace_manifest' ? { error: { code: 'PGRST202' } } : ({ data: args.p_section ? { items: [] } : { payload: {}, arrays: { creators: 251 }, updated_at: 'v1' } }) }
  await assert.rejects(readSnapshotPages(db, 'workspace_snapshots', keys), /누락/)
  assert.equal(await saveSnapshotDelta(db, keys, { creators: [] }, 'v1'), null)
})

test('brand reads reuse an unchanged version but never reuse another client or another brand', async () => {
  let calls = 0
  const db = { rpc: async () => { calls++; return { data: null } } }
  rememberSnapshot(db, { ...keys, brand_id: 'b' }, { payload: { creators: [{ id: 1 }] }, updated_at: 'v1' })
  assert.equal((await readSnapshotPages(db, 'brand_scoped_snapshots', { ...keys, brand_id: 'b' }, 'v1')).payload.creators.length, 1)
  assert.equal(calls, 0)
  assert.equal(await readSnapshotPages(db, 'brand_scoped_snapshots', { ...keys, brand_id: 'other' }, 'v1'), null)
  assert.equal(calls, 1)
})

test('UI list pages clamp after deletion and retain access to every record', () => {
  const items = Array.from({ length: 7135 }, (_, id) => id)
  assert.deepEqual(listPage(items, 2, 30).items, items.slice(30, 60))
  assert.equal(listPage([], 9, 30).page, 1)
  assert.equal(listPage(items.slice(0, 10), 50, 30).items.length, 10)
  assert.equal(listPage(items, 99999, 30).items.at(-1), 7134)
})

test('migration preserves RLS and uses row locks, expected versions, bounded pages and grants without schema rewrites', () => {
  const migration = readFileSync(new URL('../supabase/migrations/202611300001_workspace_paged_delta.sql', import.meta.url), 'utf8')
  const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8')
  assert.ok(schema.replace(/\r\n/g, '\n').includes(migration.replace(/\r\n/g, '\n')))
  assert.match(migration, /security invoker/)
  assert.doesNotMatch(migration, /security definer|disable row level security|drop table/i)
  assert.match(migration, /for update/)
  assert.match(migration, /version <> p_expected/)
  assert.match(migration, /p_limit > 250/)
  assert.match(migration, /from public, anon/)
})
