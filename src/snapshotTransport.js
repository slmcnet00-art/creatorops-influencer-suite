import { readCloudSnapshotCache, writeCloudSnapshotCache } from './workspaceCache.js'
import { compareAndSwapSnapshot } from './snapshotConcurrency.js'
import { mergeSnapshotChanges } from './workspaceSyncGuard.js'
// Keep wire snapshots separate from the merged screen state. Never diff a partial page.
const baselines = new WeakMap()
const pendingReads = new WeakMap()
const legacyClients = new WeakSet()
const PAGE_SIZE = 250
const identity = keys => JSON.stringify([keys.workspace_id, keys.brand_id ?? null])
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

export function rememberSnapshot(client, keys, row) {
  if (!row?.updated_at || !row.payload) return row
  let cache = baselines.get(client)
  if (!cache) { cache = new Map(); baselines.set(client, cache) }
  const key = identity(keys)
  const versions = cache.get(key) || new Map()
  versions.set(row.updated_at, row)
  while (versions.size > 3) versions.delete(versions.keys().next().value)
  cache.set(key, versions)
  if (row.cacheKey) void writeCloudSnapshotCache(row.cacheKey, row)
  return row
}

export function snapshotBaseline(client, keys, version) {
  return baselines.get(client)?.get(identity(keys))?.get(version)?.payload
}

function indexed(items) {
  if (!items.every(item => item && typeof item === 'object' && item.id != null)) return null
  const result = new Map(items.map(item => [String(item.id), item]))
  return result.size === items.length ? result : null
}

export function snapshotDelta(previous, next) {
  const delta = { set: {}, remove: [], arrays: {} }
  for (const key of Object.keys(previous)) if (!(key in next)) delta.remove.push(key)
  for (const [key, value] of Object.entries(next)) {
    const old = previous[key]
    if (same(old, value)) continue
    const before = Array.isArray(old) ? indexed(old) : null
    const after = Array.isArray(value) ? indexed(value) : null
    if (!before || !after) { delta.set[key] = value; continue }
    const change = {
      upsert: value.filter(item => !same(before.get(String(item.id)), item)),
      remove: [...before.keys()].filter(id => !after.has(id)),
    }
    if (!same([...before.keys()], [...after.keys()])) change.order = [...after.keys()]
    delta.arrays[key] = change
  }
  return delta
}

export const missingTransport = error => ['PGRST202', '42883'].includes(error?.code)

async function cloudCacheKey(client, keys) {
  if (!globalThis.indexedDB || !client.auth?.getSession) return null
  const { data, error } = await client.auth.getSession()
  return !error && data?.session?.user?.id ? JSON.stringify([data.session.user.id, keys.workspace_id, keys.brand_id ?? null]) : null
}

function latestRow(client, keys) {
  return [...(baselines.get(client)?.get(identity(keys))?.values() || [])].at(-1)
}

async function readChangedPages(client, keys, previous) {
  if (legacyClients.has(client)) return undefined
  const args = { p_workspace_id: keys.workspace_id, p_brand_id: keys.brand_id ?? null }
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: header, error } = await client.rpc('read_workspace_manifest', { ...args, p_known: previous?.manifest?.hashes || {} })
    if (error) { if (missingTransport(error)) { legacyClients.add(client); return undefined } throw error }
    if (!header) return null
    if (!header.hashes || !header.lists) throw new Error('공유 목록 변경 정보를 확인하지 못했습니다.')
    const payload = Object.fromEntries(Object.entries(previous?.payload || {}).filter(([key]) => key in header.hashes))
    Object.assign(payload, header.payload)
    const requests = []
    for (const [section, list] of Object.entries(header.lists)) {
      if (!Number.isInteger(list.count) || list.count < 0 || !Array.isArray(list.pages) || list.pages.length !== Math.ceil(list.count / PAGE_SIZE)) throw new Error('공유 목록 페이지 정보가 누락되었습니다.')
      const old = previous?.payload?.[section]
      const oldHashes = previous?.manifest?.lists?.[section]?.pages || []
      payload[section] = new Array(list.count)
      for (let index = 0; index < list.pages.length; index++) {
        const offset = index * PAGE_SIZE
        const length = Math.min(PAGE_SIZE, list.count - offset)
        if (old && oldHashes[index] === list.pages[index] && old.slice(offset, offset + length).length === length) {
          payload[section].splice(offset, length, ...old.slice(offset, offset + length))
        } else requests.push({ section, offset, length })
      }
    }
    let changed = false
    for (let start = 0; start < requests.length; start += 3) {
      const batch = requests.slice(start, start + 3)
      const results = await Promise.all(batch.map(page => client.rpc('read_workspace_page', {
        ...args, p_section: page.section, p_offset: page.offset, p_limit: PAGE_SIZE, p_expected: header.updated_at,
      })))
      for (let index = 0; index < results.length; index++) {
        const { data: page, error: pageError } = results[index]
        if (pageError) throw pageError
        if (page?.status === 'conflict') { changed = true; break }
        const request = batch[index]
        if (!Array.isArray(page?.items) || page.items.length !== request.length) throw new Error('공유 목록 일부가 누락되었습니다. 다시 불러와 주세요.')
        payload[request.section].splice(request.offset, request.length, ...page.items)
      }
      if (changed) break
    }
    if (!changed) return { payload, updated_at: header.updated_at, manifest: { hashes: header.hashes, lists: header.lists }, cacheKey: previous?.cacheKey }
  }
  throw new Error('다른 기기에서 목록이 변경되고 있습니다. 잠시 후 다시 불러와 주세요.')
}

export function readSnapshotPages(client, table, keys, knownVersion) {
  let pending = pendingReads.get(client)
  if (!pending) { pending = new Map(); pendingReads.set(client, pending) }
  const key = JSON.stringify([table, keys.workspace_id, keys.brand_id ?? null, knownVersion ?? null])
  if (pending.has(key)) return pending.get(key)
  const job = readSnapshotPagesOnce(client, table, keys, knownVersion).finally(() => {
    if (pending.get(key) === job) pending.delete(key)
  })
  pending.set(key, job)
  return job
}

async function readSnapshotPagesOnce(client, table, keys, knownVersion) {
  const cached = snapshotBaseline(client, keys, knownVersion)
  if (cached) return { payload: cached, updated_at: knownVersion }
  const cacheKey = await cloudCacheKey(client, keys)
  let previous = latestRow(client, keys)
  if (!previous && cacheKey) previous = await readCloudSnapshotCache(cacheKey)
  if (previous && cacheKey) {
    // An on-disk cache never proves current authorization: query the row under RLS first.
    let query = client.from(table).select('updated_at')
    for (const [key, value] of Object.entries(keys)) query = query.eq(key, value)
    const { data, error } = await query.maybeSingle()
    if (error) throw error
    if (!data) return null
    if (data.updated_at === previous.updated_at) return rememberSnapshot(client, keys, previous)
  }
  if (cacheKey) previous = { ...previous, cacheKey }
  const incremental = await readChangedPages(client, keys, previous)
  if (incremental !== undefined) return rememberSnapshot(client, keys, incremental)
  const args = { p_workspace_id: keys.workspace_id, p_brand_id: keys.brand_id ?? null }
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: header, error } = await client.rpc('read_workspace_page', args)
    if (error) {
      if (!missingTransport(error)) throw error
      let query = client.from(table).select('payload,updated_at')
      for (const [key, value] of Object.entries(keys)) query = query.eq(key, value)
      const result = await query.maybeSingle()
      if (result.error) throw result.error
      return rememberSnapshot(client, keys, result.data ? { ...result.data, cacheKey } : null)
    }
    if (!header) return null
    const payload = { ...header.payload }
    let changed = false
    // Sequential pages bound memory/network pressure. A version change restarts the whole read.
    for (const [section, count] of Object.entries(header.arrays || {})) {
      payload[section] = []
      for (let start = 0; start < count; start += PAGE_SIZE * 3) {
        const offsets = Array.from({ length: Math.min(3, Math.ceil((count - start) / PAGE_SIZE)) }, (_, index) => start + index * PAGE_SIZE)
        const pages = await Promise.all(offsets.map(p_offset => client.rpc('read_workspace_page', {
          ...args, p_section: section, p_offset, p_limit: PAGE_SIZE, p_expected: header.updated_at,
        })))
        for (let index = 0; index < pages.length; index++) {
          const { data: page, error: pageError } = pages[index]
          if (pageError) throw pageError
          if (page?.status === 'conflict') { changed = true; break }
          if (!Array.isArray(page?.items) || page.items.length !== Math.min(PAGE_SIZE, count - offsets[index])) throw new Error('공유 목록 일부가 누락되었습니다. 다시 불러와 주세요.')
          payload[section].push(...page.items)
        }
        if (changed) break
      }
      if (changed) break
    }
    if (!changed) return rememberSnapshot(client, keys, { payload, updated_at: header.updated_at, cacheKey })
  }
  throw new Error('다른 기기에서 목록이 변경되고 있습니다. 잠시 후 다시 불러와 주세요.')
}

export async function saveSnapshotDelta(client, keys, payload, expectedUpdatedAt) {
  const baseline = snapshotBaseline(client, keys, expectedUpdatedAt)
  if (!baseline) return null
  const patch = snapshotDelta(baseline, payload)
  if (!Object.keys(patch.set).length && !patch.remove.length && !Object.keys(patch.arrays).length) {
    return { status: 'saved', payload, updatedAt: expectedUpdatedAt }
  }
  const { data, error } = await client.rpc('patch_workspace_snapshot', {
    p_workspace_id: keys.workspace_id, p_brand_id: keys.brand_id ?? null,
    p_expected: expectedUpdatedAt, p_delta: patch,
  })
  if (error) { if (missingTransport(error)) return null; throw error }
  if (data?.status === 'conflict') return { status: 'conflict', updatedAt: data.updated_at }
  if (data?.status !== 'saved' || !data.updated_at) throw new Error('공유 DB 저장 결과를 확인하지 못했습니다.')
  rememberSnapshot(client, keys, { payload, updated_at: data.updated_at, cacheKey: await cloudCacheKey(client, keys) })
  return { status: 'saved', payload, updatedAt: data.updated_at }
}

const saveQueues = new WeakMap()
export function saveSnapshotRebased(client, table, keys, payload, expectedUpdatedAt) {
  let queues = saveQueues.get(client)
  if (!queues) { queues = new Map(); saveQueues.set(client, queues) }
  const key = identity(keys)
  const predecessor = queues.get(key)
  const job = (predecessor || Promise.resolve()).catch(() => {}).then(async prior => {
    let before = snapshotBaseline(client, keys, expectedUpdatedAt), next = payload, version = expectedUpdatedAt
    // A later edit in this same tab supersedes its queued predecessor, while
    // remote additions from that predecessor's rebase must still survive.
    if (prior?.status === 'saved' && predecessor.submittedVersion === expectedUpdatedAt) {
      const merged = mergeSnapshotChanges(predecessor.submittedPayload, payload, prior.payload)
      if (merged.conflicts.length) return { status: 'conflict', payload: prior.payload, updatedAt: prior.updatedAt, conflicts: merged.conflicts }
      before = prior.payload; next = merged.workspace; version = prior.updatedAt
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      if (before && same(before, next)) {
        // A local no-op is not proof that another tab hasn't saved since our read.
        const current = await readSnapshotPages(client, table, keys)
        return current?.payload && current.updated_at
          ? { status: 'saved', payload: current.payload, updatedAt: current.updated_at }
          : { status: 'conflict', payload: null, updatedAt: null }
      }
      let result = await saveSnapshotDelta(client, keys, next, version)
      if (!result) result = await compareAndSwapSnapshot(client, table, keys, next, version)
      if (result.status === 'saved') {
        rememberSnapshot(client, keys, { payload: result.payload, updated_at: result.updatedAt })
        return result
      }
      if (result.status === 'forbidden') return result
      const current = await readSnapshotPages(client, table, keys)
      const conflict = { ...result, payload: current?.payload ?? null, updatedAt: current?.updated_at ?? result.updatedAt }
      if (!before || !current?.payload || !current.updated_at) return { ...conflict, reason: !before ? '저장 기준 버전 없음' : '원격 버전 확인 불가' }
      const merged = mergeSnapshotChanges(before, next, current.payload)
      if (merged.conflicts.length) return { ...conflict, conflicts: merged.conflicts }
      before = current.payload; next = merged.workspace; version = current.updated_at
    }
    return { status: 'conflict', message: '다른 기기에서 계속 수정 중입니다. 내 변경사항은 보존했습니다.' }
  }).finally(() => { if (queues.get(key) === job) queues.delete(key) })
  job.submittedPayload = payload
  job.submittedVersion = expectedUpdatedAt
  queues.set(key, job)
  return job
}
