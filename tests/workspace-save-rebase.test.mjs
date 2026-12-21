import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeSnapshotChanges } from '../src/workspaceSyncGuard.js'
import { rememberSnapshot, saveSnapshotRebased } from '../src/snapshotTransport.js'
import { memorySupabase } from './helpers/memorySupabase.mjs'

test('two tabs add different brands/campaigns without losing either tab or confirmed planning fields', () => {
  const base = { brands: [{ id: 'b', name: 'Brand' }], campaigns: [] }
  const local = { ...base, campaigns: [{ id: 'new', shortformDraft: { brand: { confirmedHook: 'hook', cta: 'CTA' } } }] }
  const remote = { ...base, brands: [...base.brands, { id: 'other' }] }
  const result = mergeSnapshotChanges(base, local, remote)
  assert.deepEqual(result.conflicts, [])
  assert.deepEqual(result.workspace.brands, remote.brands)
  assert.deepEqual(result.workspace.campaigns, local.campaigns)
  assert.deepEqual(base.campaigns, [])
})

test('different fields merge; competing edits, delete-vs-edit and conflicting array order remain explicit', () => {
  const base = { campaigns: [{ id: 1, title: 'old', budget: 0 }, { id: 2 }] }
  const local = { campaigns: [{ id: 1, title: 'mine', budget: 0 }, { id: 2 }] }
  const remote = { campaigns: [{ id: 1, title: 'old', budget: 100 }, { id: 2 }] }
  assert.deepEqual(mergeSnapshotChanges(base, local, remote).workspace.campaigns[0], { id: 1, title: 'mine', budget: 100 })
  assert.ok(mergeSnapshotChanges(base, local, { campaigns: [{ id: 1, title: 'theirs', budget: 0 }] }).conflicts.length)
  assert.ok(mergeSnapshotChanges(base, local, { campaigns: [{ id: 2 }] }).conflicts.length)
  assert.equal(mergeSnapshotChanges(base, base, { campaigns: [] }).workspace.campaigns.length, 0)
})

test('save rebases only nonconflicting changes against fresh DB version using CAS', async () => {
  const base = { campaigns: [], brands: [{ id: 'b' }] }
  const remote = { ...base, brands: [{ id: 'b' }, { id: 'other' }] }
  const local = { ...base, campaigns: [{ id: 'test', budget: 0 }] }
  const calls = []
  const db = { rpc: async (name, args) => {
    calls.push({ name, args })
    if (name === 'patch_workspace_snapshot') return { data: args.p_expected === 'v1' ? { status: 'conflict', updated_at: 'v2' } : { status: 'saved', updated_at: 'v3' } }
    if (name === 'read_workspace_manifest') return { error: { code: 'PGRST202' } }
    return { data: { payload: remote, arrays: {}, updated_at: 'v2' } }
  } }
  rememberSnapshot(db, { workspace_id: 'w' }, { payload: base, updated_at: 'v1' })
  const result = await saveSnapshotRebased(db, 'workspace_snapshots', { workspace_id: 'w' }, local, 'v1')
  assert.equal(result.status, 'saved')
  assert.deepEqual(result.payload, { ...remote, campaigns: local.campaigns })
  assert.equal(calls.filter(c => c.name === 'patch_workspace_snapshot').at(-1).args.p_expected, 'v2')
})

test('same-field conflict never retries a write and unknown baseline never overwrites a remote row', async () => {
  const db = { rpc: async name => name === 'read_workspace_manifest' ? { error: { code: 'PGRST202' } } : ({ data: name === 'patch_workspace_snapshot' ? { status: 'conflict', updated_at: 'v2' } : { payload: { title: 'remote' }, arrays: {}, updated_at: 'v2' } }) }
  rememberSnapshot(db, { workspace_id: 'w' }, { payload: { title: 'base' }, updated_at: 'v1' })
  const result = await saveSnapshotRebased(db, 'workspace_snapshots', { workspace_id: 'w' }, { title: 'local' }, 'v1')
  assert.equal(result.status, 'conflict')
  assert.equal(result.payload.title, 'remote')
})

test('two queued edits in one tab keep the later value while preserving a remote addition', async () => {
  const keys = { workspace_id: 'w' }, base = { campaigns: [{ id: 1, title: 'base' }], brands: [] }
  let row = { payload: { ...base, brands: [{ id: 'remote' }] }, updated_at: 'v2' }
  const db = { rpc: async (name, args) => {
    if (name === 'patch_workspace_snapshot') {
      if (args.p_expected !== row.updated_at) return { data: { status: 'conflict', updated_at: row.updated_at } }
      row = { payload: { ...row.payload, campaigns: args.p_delta.arrays.campaigns.upsert }, updated_at: row.updated_at + '+' }
      return { data: { status: 'saved', updated_at: row.updated_at } }
    }
    if (name === 'read_workspace_manifest') return { error: { code: 'PGRST202' } }
    return { data: { ...row, arrays: {} } }
  } }
  rememberSnapshot(db, keys, { payload: base, updated_at: 'v1' })
  const [one, two] = await Promise.all(['first', 'second'].map(title => saveSnapshotRebased(db, 'workspace_snapshots', keys, { ...base, campaigns: [{ id: 1, title }] }, 'v1')))
  assert.equal(one.status, 'saved')
  assert.equal(two.status, 'saved')
  assert.equal(two.payload.campaigns[0].title, 'second')
  assert.deepEqual(two.payload.brands, [{ id: 'remote' }])
})

test('unknown baseline cannot overwrite an existing row even when expected version is empty', async () => {
  const db = memorySupabase({ brand_scoped_snapshots: [{ workspace_id: 'w', brand_id: 'b', updated_at: 'v2', payload: { title: 'remote' } }] })
  db.rpc = async () => ({ error: { code: 'PGRST202' } })
  const result = await saveSnapshotRebased(db, 'brand_scoped_snapshots', { workspace_id: 'w', brand_id: 'b' }, { title: 'local' }, '')
  assert.equal(result.status, 'conflict')
  assert.equal(db.tables.brand_scoped_snapshots[0].payload.title, 'remote')
})

test('a no-op save refreshes remote data instead of acknowledging an obsolete version', async () => {
  const db = { rpc: async name => name === 'read_workspace_manifest' ? { error: { code: 'PGRST202' } } : { data: { payload: { campaigns: [{ id: 'remote' }] }, arrays: {}, updated_at: 'v2' } } }
  const keys = { workspace_id: 'w' }, base = { campaigns: [] }
  rememberSnapshot(db, keys, { payload: base, updated_at: 'v1' })
  const result = await saveSnapshotRebased(db, 'workspace_snapshots', keys, base, 'v1')
  assert.equal(result.updatedAt, 'v2')
  assert.deepEqual(result.payload.campaigns, [{ id: 'remote' }])
})

test('A then B selection merges a newly introduced draft object across tab versions', () => {
  const base = { campaigns: [{ id: 'c', budget: 0 }] }
  const a = { url: 'https://www.youtube.com/shorts/T9Ggf25cdaE', role: 'A' }
  const b = { url: 'https://www.youtube.com/shorts/eE5TJKZ0-jg', role: 'B' }
  const remote = { campaigns: [{ ...base.campaigns[0], shortformDraft: { references: { A: a } } }] }
  const local = { campaigns: [{ ...base.campaigns[0], shortformDraft: { references: { A: a, B: b }, brand: { confirmedHook: 'hook', cta: 'CTA' } } }] }
  const result = mergeSnapshotChanges(base, local, remote)
  assert.deepEqual(result.conflicts, [])
  assert.deepEqual(result.workspace, local)
  const changed = structuredClone(remote)
  changed.campaigns[0].shortformDraft.references.A.url = 'https://www.youtube.com/shorts/other'
  assert.ok(mergeSnapshotChanges(base, local, changed).conflicts.length)
})
