// IndexedDB stores structured data without localStorage's small synchronous string quota.
let database
const initial = new Map()
let queue = Promise.resolve()

function openDatabase() {
  if (database) return database
  database = new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(new Error('IndexedDB unavailable')); return }
    const request = globalThis.indexedDB.open('creatorops-workspace-cache', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('workspaces')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Browser cache upgrade blocked'))
  })
  return database
}

async function write(key, value) {
  const db = await openDatabase()
  await new Promise((resolve, reject) => {
    const tx = db.transaction('workspaces', 'readwrite')
    tx.objectStore('workspaces').put(value, key)
    tx.oncomplete = resolve
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error || new Error('Cache write aborted'))
  })
  initial.set(key, value)
  // Delete the old large string only after the durable transaction committed.
  try { globalThis.localStorage?.removeItem(key) } catch { /* Cache works without localStorage. */ }
}

export function persistWorkspaceCache(key, value) {
  // Serialize writes so an older in-flight save cannot replace a newer workspace.
  const pending = queue.catch(() => {}).then(() => write(key, value))
  queue = pending
  return pending
}

export async function prepareWorkspaceCache(key) {
  try {
    const db = await openDatabase()
    const value = await new Promise((resolve, reject) => {
      const request = db.transaction('workspaces', 'readonly').objectStore('workspaces').get(key)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    if (value) { initial.set(key, value); return }
  } catch { /* Legacy cache remains available when IndexedDB is unavailable. */ }
  try {
    const legacy = globalThis.localStorage?.getItem(key)
    if (legacy) initial.set(key, JSON.parse(legacy))
  } catch { /* Cloud hydration remains authoritative. */ }
}

export const initialWorkspaceCache = key => initial.get(key)

// Raw cloud snapshots use a different namespace from the editable screen cache.
// Callers must check the current user's server-side row visibility and version first.
export async function readCloudSnapshotCache(key) {
  try {
    const db = await openDatabase()
    return await new Promise((resolve, reject) => {
      const request = db.transaction('workspaces', 'readonly').objectStore('workspaces').get(`cloud:${key}`)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } catch { return undefined }
}

export function writeCloudSnapshotCache(key, row) {
  // Cache failure must never turn a confirmed server save into a failed save.
  return persistWorkspaceCache(`cloud:${key}`, row).catch(() => {})
}
