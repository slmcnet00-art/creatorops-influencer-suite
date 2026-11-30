import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readSnapshotPages } from '../src/snapshotTransport.js'
import { indexedCreatorsByIds } from '../src/creatorLookup.js'

function fixture() {
  const rows = Array.from({ length: 700 }, (_, id) => ({ id, followers: 1 }))
  let version = 'v1', phase = 0, pages = [], active = 0, peak = 0
  const db = { rpc: async (name, args) => {
    if (name === 'read_workspace_manifest') return { data: {
      payload: args.p_known.note === 'same' ? {} : { note: 'retained', empty: [] },
      hashes: phase === 2 ? { creators: 'changed-again', empty: 'empty' } : { creators: phase ? 'changed' : 'original', note: 'same', empty: 'empty' },
      lists: { creators: { count: rows.length, pages: phase ? ['page-0', 'changed-page-1', 'page-2'] : ['page-0', 'page-1', 'page-2'] } },
      updated_at: version,
    } }
    pages.push(args.p_offset); active++; peak = Math.max(peak, active)
    await new Promise(resolve => setTimeout(resolve, 0)); active--
    return { data: { items: rows.slice(args.p_offset, args.p_offset + 250) } }
  } }
  return { db, rows, pages: () => pages, peak: () => peak, edit() { rows[300] = { id: 300, followers: 99 }; phase = 1; version = 'v2'; pages = [] }, removeField() { phase = 2; version = 'v3'; pages = [] } }
}

test('a remote change downloads only its changed page and retains the other 699 records and small fields', async () => {
  const h = fixture(), keys = { workspace_id: 'w' }
  const initial = await readSnapshotPages(h.db, 'workspace_snapshots', keys)
  assert.deepEqual(initial.payload.creators, h.rows)
  assert.equal(h.peak(), 3)
  h.edit()
  const next = await readSnapshotPages(h.db, 'workspace_snapshots', keys)
  assert.deepEqual(h.pages(), [250])
  assert.equal(next.payload.creators[300].followers, 99)
  assert.equal(next.payload.creators[299].followers, 1)
  assert.equal(next.payload.creators.length, 700)
  assert.equal(next.payload.note, 'retained')
  assert.deepEqual(next.payload.empty, [])
  assert.equal(next.updated_at, 'v2')
  h.removeField()
  const deleted = await readSnapshotPages(h.db, 'workspace_snapshots', keys)
  assert.equal('note' in deleted.payload, false)
  assert.deepEqual(h.pages(), [])
})

test('corrupt manifest cannot install a partial array or become a write baseline', async () => {
  const db = { rpc: async () => ({ data: { payload: {}, hashes: { creators: 'hash' }, lists: { creators: { count: 500, pages: ['only-one'] } }, updated_at: 'v1' } }) }
  await assert.rejects(readSnapshotPages(db, 'workspace_snapshots', { workspace_id: 'w' }), /페이지 정보/)
})

test('manifest permissions fail closed without returning cached data or using legacy reads', async () => {
  const h = fixture()
  await readSnapshotPages(h.db, 'workspace_snapshots', { workspace_id: 'w' })
  let calls = 0
  h.db.rpc = async () => { calls++; return { error: { code: '42501' } } }
  await assert.rejects(readSnapshotPages(h.db, 'workspace_snapshots', { workspace_id: 'w' }), error => error.code === '42501')
  assert.equal(calls, 1)
})

test('creator index preserves old strict ID semantics, duplicate ordering and refreshes on a new array', () => {
  const first = { id: 1, name: 'first' }, second = { id: 1, name: 'duplicate' }, text = { id: '1', name: 'text' }
  const creators = [first, second, text]
  assert.deepEqual(indexedCreatorsByIds(creators, ['1', 1, 404, 1]), [text, first, first])
  assert.deepEqual(indexedCreatorsByIds([{ ...first, name: 'new' }], [1]), [{ id: 1, name: 'new' }])
})

test('10k creator lookup indexes once per array instead of rescanning each selected ID', () => {
  let reads = 0
  const creators = Array.from({ length: 10000 }, (_, id) => ({ get id() { reads++; return id } }))
  const ids = Array.from({ length: 5000 }, (_, id) => id * 2)
  assert.equal(indexedCreatorsByIds(creators, ids).length, 5000)
  const firstReads = reads
  for (let i = 0; i < 20; i++) assert.equal(indexedCreatorsByIds(creators, ids).length, 5000)
  assert.equal(reads, firstReads)
  assert.ok(firstReads < 40000)
})

test('incremental manifest migration retains invoker RLS and is mirrored in the schema', () => {
  const sql = readFileSync(new URL('../supabase/migrations/202611300002_workspace_page_manifest.sql', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
  const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
  assert.ok(schema.includes(sql))
  assert.match(sql, /security invoker/)
  assert.doesNotMatch(sql, /security definer|disable row level security/i)
})
