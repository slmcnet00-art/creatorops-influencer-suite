export function snapshotMergeDecision(remoteVersion, acknowledgedVersion, hasPendingEdits) {
  if (remoteVersion === acknowledgedVersion) return 'ignore'
  return hasPendingEdits ? 'conflict' : 'merge'
}

export function brandSnapshotSignature(versions) {
  return Object.entries(versions).map(([id, version]) => `${id}:${version || ''}`).sort().join('|')
}

// Three-way merge: only changes relative to the acknowledged snapshot are ours.
// Missing values are distinct from null; deletes must not resurrect remote edits.
export function mergeSnapshotChanges(base, local, remote) {
  const missing = Symbol('missing'), conflicts = []
  const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b)
  const object = value => value && value !== missing && typeof value === 'object' && !Array.isArray(value)
  const keyed = value => Array.isArray(value) && value.every(item => object(item) && item.id != null) && new Set(value.map(item => String(item.id))).size === value.length
  function merge(before, mine, theirs, path) {
    if (same(mine, before)) return theirs
    if (same(theirs, before) || same(mine, theirs)) return mine
    if (path === 'activeBrandId') return mine // Per-browser navigation, not campaign data.
    if (before === missing && object(mine) && object(theirs)) before = {}
    if (before === missing && keyed(mine) && keyed(theirs)) before = []
    if (object(before) && object(mine) && object(theirs)) {
      const result = {}
      for (const key of new Set([...Object.keys(before), ...Object.keys(mine), ...Object.keys(theirs)])) {
        const value = merge(Object.hasOwn(before, key) ? before[key] : missing, Object.hasOwn(mine, key) ? mine[key] : missing, Object.hasOwn(theirs, key) ? theirs[key] : missing, path ? `${path}.${key}` : key)
        if (value !== missing) result[key] = value
      }
      return result
    }
    if (keyed(before) && keyed(mine) && keyed(theirs)) {
      const maps = [before, mine, theirs].map(rows => new Map(rows.map(row => [String(row.id), row])))
      const values = new Map()
      for (const id of new Set(maps.flatMap(map => [...map.keys()]))) {
        const value = merge(...maps.map(map => map.has(id) ? map.get(id) : missing), `${path}[${id}]`)
        if (value !== missing) values.set(id, value)
      }
      const common = before.map(row => String(row.id)).filter(id => maps[1].has(id) && maps[2].has(id))
      const commonIds = new Set(common)
      const orders = [mine, theirs].map(rows => rows.map(row => String(row.id)).filter(id => commonIds.has(id)))
      const changed = orders.map(order => !same(order, common))
      if (changed.every(Boolean) && !same(orders[0], orders[1])) conflicts.push(`${path}.order`)
      const order = changed[0] ? mine : theirs
      const ids = [...new Set([...order, ...mine, ...theirs].map(row => String(row.id)))]
      return ids.filter(id => values.has(id)).map(id => values.get(id))
    }
    conflicts.push(path)
    return mine
  }
  return { workspace: merge(base, local, remote, ''), conflicts }
}
