const indexes = new WeakMap()

// React workspace updates replace the creators array. Index once per array version.
export function indexedCreatorsByIds(creators, ids) {
  let index = indexes.get(creators)
  if (!index) {
    index = new Map()
    for (const creator of creators) if (!index.has(creator.id)) index.set(creator.id, creator)
    indexes.set(creators, index)
  }
  return ids.map(id => index.get(id)).filter(Boolean)
}
