import { readSnapshotPages } from '../src/snapshotTransport.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { memorySupabase } from './helpers/memorySupabase.mjs'
import { mergeBrandWorkspaceSnapshots } from '../shared/brandWorkspaceSnapshots.js'
import { brandSnapshotSignature } from '../src/workspaceSyncGuard.js'

function watcher(kind, options, gate) {
  const db = memorySupabase({ workspace_snapshots: [{ workspace_id: 'w', updated_at: 'v1', payload: { brands: [], campaigns: [], creators: [] } }], brand_scoped_snapshots: [{ workspace_id: 'w', brand_id: 'b', updated_at: 'v1', payload: { creators: [{ id: 1, followers: 1 }] } }] })
  const queries = [], events = []
  const originalFrom = db.from.bind(db)
  db.from = table => {
    const query = originalFrom(table), select = query.select, maybeSingle = query.maybeSingle, then = query.then
    query.select = columns => { queries.push({ table, columns }); return select(columns) }
    if (gate) {
      query.maybeSingle = async () => { await gate; return maybeSingle() }
      query.then = (resolve, reject) => gate.then(() => then(resolve, reject))
    }
    return query
  }
  let poll
  db.rpc = async () => ({ error: { code: 'PGRST202' } })
  const readBrandSnapshotPages = async client => { const { data } = await client.from('brand_scoped_snapshots').select('brand_id,payload,updated_at').eq('workspace_id', 'w').order('brand_id'); return data }
  const context = vm.createContext({ readSnapshotPages, readBrandSnapshotPages, getSupabaseClient: () => db, WORKSPACE_ID: 'w', mergeBrandWorkspaceSnapshots, brandSnapshotSignature, window: { setInterval: fn => { poll = fn; return 1 }, clearInterval() {} } })
  const source = readFileSync(new URL('../src/backendSync.js', import.meta.url), 'utf8')
  const start = kind === 'full' ? 'export function watchCloudWorkspace(' : 'export function watchBrandCloudWorkspaces('
  const end = kind === 'full' ? 'export async function loadBrandCloudWorkspaces(' : 'const RAW_STATUS_TO_DB'
  vm.runInContext(source.slice(source.indexOf(start), source.indexOf(end)).replace('export function', 'function'), context)
  const stop = context[kind === 'full' ? 'watchCloudWorkspace' : 'watchBrandCloudWorkspaces'](event => events.push(event), options)
  return { db, queries, events, stop, poll: () => poll() }
}

for (const kind of ['full', 'brand']) {
  test(`${kind} slow network coalesces overlapping polling instead of starting twenty downloads`, async () => {
    let release
    const gate = new Promise(resolve => { release = resolve })
    const h = watcher(kind, { after: kind === 'full' ? 'v1' : 'b:v1' }, gate)
    const jobs = Array.from({ length: 20 }, () => h.poll())
    try { assert.equal(h.queries.length, 1) } finally { release() }
    await Promise.all(jobs)
    assert.equal(h.events.length, 0)
    await h.poll()
    assert.equal(h.queries.length, 2)
  })

  test(`${kind} transport failure reports an error and permits the next polling attempt`, async () => {
    const h = watcher(kind, { after: kind === 'full' ? 'v1' : 'b:v1' })
    const from = h.db.from
    let fail = true
    h.db.from = table => { if (fail) { fail = false; throw Error('temporary network loss') } return from(table) }
    await h.poll()
    assert.equal(h.events[0].status, 'error')
    await h.poll()
    assert.equal(h.queries.length, 1)
  })

  test(`${kind} stopping during a pending poll never delivers stale data`, async () => {
    let release
    const gate = new Promise(resolve => { release = resolve })
    const h = watcher(kind, { after: '' }, gate)
    const pending = h.poll()
    h.stop()
    release()
    await pending
    assert.equal(h.events.length, 0)
    await h.poll()
    assert.equal(h.queries.length, 1)
  })

  test(`${kind} idle and own-save polling never re-downloads the snapshot payload`, async () => {
    const after = kind === 'full' ? 'v1' : 'b:v1'
    const h = watcher(kind, { after, getAcknowledgedVersion: () => after })
    for (let i = 0; i < 10; i++) await h.poll()
    assert.equal(h.queries.length, 10)
    assert.ok(h.queries.every(query => !query.columns.includes('payload')))
    assert.equal(h.events.length, 0)
  })

  test(`${kind} remote updates still load the latest payload once, then return to metadata-only reads`, async () => {
    const h = watcher(kind, { after: kind === 'full' ? 'v1' : 'b:v1' })
    if (kind === 'full') h.db.tables.workspace_snapshots[0].updated_at = 'v2'
    else { h.db.tables.brand_scoped_snapshots[0].updated_at = 'v2'; h.db.tables.brand_scoped_snapshots[0].payload.creators[0].followers = 2 }
    await h.poll()
    assert.equal(h.events.length, 1)
    assert.equal(h.events[0].status, 'updated')
    const payloadReads = h.queries.filter(query => query.columns.includes('payload')).length
    await h.poll()
    assert.equal(h.queries.filter(query => query.columns.includes('payload')).length, payloadReads)
    assert.equal(h.events.length, 1)
    h.stop()
    const reads = h.queries.length
    await h.poll()
    assert.equal(h.queries.length, reads)
  })
}
