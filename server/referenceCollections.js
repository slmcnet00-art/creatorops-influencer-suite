import { collectionCriteria, collectionCounts, qualifyReference } from '../shared/referenceCollection.js'
const JOB = 'reference-collection.v1'
const problem = (status, message) => Object.assign(new Error(message), { status })
const staff = user => { if (!user?.id || !['Owner', 'Admin', 'Manager', 'Marketer', 'Analyst'].includes(user.role)) throw problem(403, '팀 계정으로 로그인해야 레퍼런스 수집을 사용할 수 있습니다.') }
const full = user => ['Owner', 'Admin'].includes(user?.role)
const publicJob = row => { const { records: _records, tasks: _tasks, ...progress } = row.metadata; void _records; void _tasks; return { id: String(row.id), ...progress } }
export function collectionTasks(criteria) {
  const extras = { KR: ['숏폼', '간단', '꿀팁'], JP: ['ショート', '簡単', 'コツ'], US: ['shorts', 'easy', 'tips'] }
  return criteria.platforms.flatMap(platform => criteria.countries.flatMap(country => criteria.topics.flatMap(topic => ['', ...(extras[country] || ['short video'])].map(suffix => ({ platform, country, query: `${topic} ${suffix}`.trim() })))))
}
export function matchesCollectionTopic(record, topics) {
  const text = `${record.title} ${record.description || ''} ${record.topic || ''} ${(record.tags || []).join(' ')}`.toLowerCase()
  return topics.some(topic => text.includes(topic.toLowerCase()))
}
// Reuse the existing operational job store: workspace isolation and CAS are identical to quota counters.
// Result arrays are bounded (3 platforms x 1,000). HTTP responses page them; never put them in browser storage.
export function supabaseCollectionStore(getClient, workspaceId) {
  const table = () => { const c = getClient(); if (!c) throw problem(503, '공유 작업 DB가 연결되지 않았습니다.'); return c.from('job_runs') }
  const scope = query => query.eq('workspace_id', workspaceId).eq('job_name', JOB)
  return {
    async create(metadata) { const r = await table().insert({ workspace_id: workspaceId, job_name: JOB, status: 'running', metadata, detail: '레퍼런스 대량 수집' }).select('id,metadata').single(); if (r.error) throw r.error; return r.data },
    async read(id) { const r = await scope(table().select('id,metadata')).eq('id', id).maybeSingle(); if (r.error) throw r.error; return r.data },
    async list(user) { let q = scope(table().select('id,metadata')).order('started_at', { ascending: false }).limit(20); if (!full(user)) q = q.eq('metadata->>actorId', user.id); const r = await q; if (r.error) throw r.error; return r.data || [] },
    async scan(after = 0, user) { let q = scope(table().select('id,metadata')).gt('id', after).order('id').limit(10); if (user && !full(user)) q = q.eq('metadata->>actorId', user.id); const r = await q; if (r.error) throw r.error; return r.data || [] },
    async swap(row, metadata) { const terminal = ['completed', 'needs_more_sources'].includes(metadata.state); const r = await scope(table().update({ metadata, status: terminal ? 'success' : metadata.state === 'blocked' ? 'failed' : 'running', finished_at: terminal ? new Date().toISOString() : null })).eq('id', row.id).eq('metadata', JSON.stringify(row.metadata)).select('id,metadata').maybeSingle(); if (r.error) throw r.error; return r.data },
  }
}
export function createReferenceCollections({ store, search, seed = [], now = () => Date.now(), schedule = fn => setImmediate(fn) }) {
  const active = new Set(), libraryCache = new Map(), clock = () => new Date(now()).toISOString()
  async function clean(row) {
    const records = row.metadata.records.filter(r => r.platform !== 'YouTube' || now() - Date.parse(r.collectedAt) < 30 * 86400000)
    if (records.length === row.metadata.records.length) return row
    return await change(row, { records, state: 'blocked', cursor: 0, leaseUntil: 0, message: '30일 경과 YouTube 자료를 삭제했습니다. 이어서 수집하면 현재 정보로 다시 확인합니다.' }) || await store.read(row.id)
  }
  async function owned(user, id) { staff(user); if (!/^\d+$/.test(String(id))) throw problem(400, '작업 ID가 올바르지 않습니다.'); const row = await store.read(id); if (!row) throw problem(404, '수집 작업을 찾을 수 없습니다.'); if (!full(user) && row.metadata.actorId !== user.id) throw problem(403, '다른 사용자의 작업은 열 수 없습니다.'); return clean(row) }
  const done = m => Object.values(collectionCounts(m.criteria, m.records)).every(n => n >= m.criteria.target)
  async function change(row, patch) { libraryCache.clear(); return store.swap(row, { ...row.metadata, ...patch, revision: row.metadata.revision + 1, updatedAt: clock() }) }
  async function run(id) {
    if (active.has(String(id))) return
    active.add(String(id))
    try {
      let row = await store.read(id)
      while (row && ['queued', 'running'].includes(row.metadata.state)) {
        const m = row.metadata
        if (m.leaseUntil > now()) return
        const claimed = await change(row, { state: 'running', leaseUntil: now() + 10 * 60 * 1000 })
        if (!claimed) return
        row = claimed
        const task = m.tasks[m.cursor]
        if (done(m) || !task) { await change(row, { state: done(m) ? 'completed' : 'needs_more_sources', leaseUntil: 0, message: done(m) ? '목표 수량을 확보했습니다.' : '현재 검색 조건과 연결된 공급원에서 확인 가능한 결과를 소진했습니다. 목표 수량 미달이며 조건을 바꿔 새 작업을 만들 수 있습니다.' }); return }
        if (collectionCounts(m.criteria, m.records)[task.platform] >= m.criteria.target) { row = await change(row, { cursor: m.cursor + 1, leaseUntil: 0 }); continue }
        try {
          const found = await search({ ...task, maxResults: 50, sort: 'views', strict: true })
          let latest = await store.read(id)
          // A pause/cancel during an upstream request still checkpoints its result once, and never replays a completed task.
          if (latest.metadata.revision !== row.metadata.revision && latest.metadata.state !== 'paused') return
          const unique = new Map(latest.metadata.records.map(r => [r.key, r]))
          let rejected = 0, duplicates = 0
          for (const raw of found) {
            const ref = qualifyReference(raw, m.criteria, now())
            if (!ref) { rejected++; continue }
            if (unique.has(ref.key)) { duplicates++; continue }
            if ([...unique.values()].filter(r => r.platform === ref.platform).length < m.criteria.target) unique.set(ref.key, ref)
          }
          row = await change(latest, { records: [...unique.values()], cursor: m.cursor + 1, rejected: latest.metadata.rejected + rejected, duplicates: latest.metadata.duplicates + duplicates,
            state: latest.metadata.state === 'paused' ? 'paused' : 'running', leaseUntil: 0, message: `${task.platform} · ${task.country} · ${task.query} 처리 완료` })
        } catch (error) {
          const latest = await store.read(id)
          if (latest.metadata.state === 'paused') { await change(latest, { leaseUntil: 0 }); return }
          await change(latest, { state: 'blocked', leaseUntil: 0, message: [401, 403].includes(error.status) ? '공급원 인증·권한을 확인한 뒤 이어서 수집하세요.' : error.status === 429 ? '공급원 사용량 한도에 도달했습니다. 한도 복구 후 이어서 수집하세요.' : '검색 요청이 중단됐습니다. 연결 상태를 확인하고 이어서 수집하세요.' })
          return
        }
      }
    } finally { active.delete(String(id)) }
  }
  function enqueue(id) { schedule(() => run(id).catch(() => {})) }
  const validSeed = criteria => seed.map(r => qualifyReference(r, criteria, now())).filter(Boolean)
  async function start(user, input) {
    staff(user); const criteria = collectionCriteria(input)
    const records = [], seen = new Set()
    for (const r of validSeed(criteria).filter(r => matchesCollectionTopic(r, criteria.topics))) if (!seen.has(r.key) && records.filter(x => x.platform === r.platform).length < criteria.target) { seen.add(r.key); records.push(r) }
    const row = await store.create({ criteria, actorId: user.id, revision: 0, state: 'queued', records, reused: records.length, tasks: collectionTasks(criteria), cursor: 0, rejected: 0, duplicates: 0, leaseUntil: 0, createdAt: clock(), updatedAt: clock(), message: '기존 검증 자료부터 재사용하고 부족분을 검색합니다.' })
    libraryCache.clear()
    enqueue(row.id); return present(row)
  }
  const present = row => ({ ...publicJob(row), counts: collectionCounts(row.metadata.criteria, row.metadata.records), total: row.metadata.records.length, taskCount: row.metadata.tasks.length,
    resumable: ['paused', 'blocked', 'queued', 'running'].includes(row.metadata.state) && row.metadata.leaseUntil <= now() })
  async function control(user, id, action) {
    const row = await owned(user, id), m = row.metadata
    if (!['pause', 'resume'].includes(action)) throw problem(400, '지원하지 않는 작업입니다.')
    if (action === 'pause' && !['queued', 'running'].includes(m.state)) throw problem(409, '진행 중인 작업만 중단할 수 있습니다.')
    if (action === 'resume' && !present(row).resumable) throw problem(409, '실행 중이거나 재개할 결과가 없습니다.')
    const next = await change(row, { state: action === 'pause' ? 'paused' : 'queued', message: action === 'pause' ? '현재 검색 단위 저장 후 중단합니다.' : '저장한 지점부터 다시 수집합니다.' })
    if (!next) throw problem(409, '상태가 변경됐습니다. 새로고침해주세요.')
    if (action === 'resume') enqueue(id)
    return present(next)
  }
  async function library(user, query = {}) {
    staff(user)
    const cacheKey = full(user) ? 'full-workspace' : user.id, cached = libraryCache.get(cacheKey)
    let jobs = cached?.expiresAt > now() ? cached.jobs : null
    if (!jobs) {
      jobs = []
      if (store.scan) {
        let after = 0, batch
        do { batch = await store.scan(after, user); jobs.push(...await Promise.all(batch.map(clean))); if (batch.length) after = batch.at(-1).id } while (batch.length)
      } else jobs = await Promise.all((await store.list(user)).map(clean))
      if (libraryCache.size >= 100) libraryCache.clear()
      libraryCache.set(cacheKey, { jobs, expiresAt: now() + 30000 })
    }
    const all = new Map()
    for (const raw of [...seed, ...jobs.flatMap(j => j.metadata.records || [])]) {
      const p = raw.platform === 'YouTube Shorts' ? 'YouTube' : raw.platform === 'Instagram Reels' ? 'Instagram' : raw.platform
      const r = qualifyReference({ ...raw, platform: p }, { platforms: ['YouTube', 'Instagram', 'TikTok'], countries: [raw.country], minViews: 0, maxDuration: 180 }, now())
      if (r && (!all.has(r.key) || Date.parse(r.collectedAt) >= Date.parse(all.get(r.key).collectedAt))) all.set(r.key, r)
    }
    let items = [...all.values()].filter(r => (!query.platform || r.platform === query.platform) && (!query.country || r.country === query.country) && (!query.format || r.format === query.format) && (!query.q || matchesCollectionTopic(r, [String(query.q).slice(0, 80)]))).sort((a, b) => b.views - a.views)
    const total = items.length, page = Math.max(1, Math.min(Math.ceil(total / 20) || 1, Number(query.page) || 1))
    items = items.slice((page - 1) * 20, page * 20)
    return { items, total, page, pageSize: 20 }
  }
  return { start, control, library, run, async read(user, id) { return present(await owned(user, id)) }, async list(user) { staff(user); return (await Promise.all((await store.list(user)).map(clean))).map(present) },
    async purgeExpired() { if (!store.scan) return; let after = 0, rows; do { rows = await store.scan(after); for (const row of rows) await clean(row); if (rows.length) after = rows.at(-1).id } while (rows.length) } }
}
