const total = values => { const known = values.filter(value => value != null); return known.length ? known.reduce((sum, value) => sum + value, 0) : null }

// Rows of the performance table: filtered by format, optionally one per video across its channels, and sorted with unknowns last.
export function performanceRows(source, { format = 'all', sort = 'recent', merged = false } = {}) {
  const wanted = source.filter(row => format === 'all' || String(row.formatId ?? 'none') === format)
  const groups = new Map()
  for (const row of wanted) { const key = merged ? row.videoKey : 'post-' + row.id; groups.set(key, [...(groups.get(key) || []), row]) }
  const rows = [...groups].map(([key, members]) => {
    const first = members.reduce((a, b) => String(a.publishedAt || '') <= String(b.publishedAt || '') ? a : b)
    // A day's total is shown only when every channel was measured that day; a partial sum would look like a drop.
    const day = id => members.every(row => row.days[id] != null) ? total(members.map(row => row.days[id])) : null
    return { key, ids: members.map(row => row.id), title: first.title, topic: first.topic, formatId: first.formatId, formatName: first.formatName, channels: [...new Set(members.map(row => row.accountName))], links: members.flatMap(row => row.platforms), publishedAt: first.publishedAt, ageDays: first.ageDays,
      views: total(members.map(row => row.views)), likes: total(members.map(row => row.likes)), comments: total(members.map(row => row.comments)), days: { 1: day('1'), 3: day('3'), 7: day('7') } }
  })
  const value = row => sort === 'views' ? row.views : row.days[sort]
  return rows.sort((a, b) => sort === 'recent' ? String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')) : (value(b) ?? -1) - (value(a) ?? -1))
}
