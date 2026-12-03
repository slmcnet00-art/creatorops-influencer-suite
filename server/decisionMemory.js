import { randomUUID } from 'node:crypto'
import { apiError, readSettings, updateSettings, seal, unseal } from './integrationStore.js'
import { candidateHash } from './osFeedbackCandidates.js'

const features = new Set(['creator-recommendation', 'campaign-strategy', 'content-guide', 'outreach-message'])
const empty = () => ({ revision: 0, cases: [] })
const scopeKeys = ['projectId', 'brandId', 'productId', 'market', 'channel']
const sameProjectScope = (left, right) => scopeKeys.every(key => left[key] === right[key])
const scopedLimit = 4
export function createDecisionMemory({ getClient, workspaceId, env = process.env, audit = async () => {}, verifyOsCandidate }) {
  const decode = settings => settings.decisionMemoryVault ? unseal(settings.decisionMemoryVault, env) : empty()
  async function read() { return decode((await readSettings(getClient(), workspaceId)).settings || {}) }
  async function mutate(revision, fn) {
    let result
    await updateSettings(getClient(), workspaceId, settings => {
      const memory = decode(settings)
      if (!Number.isInteger(revision) || memory.revision !== revision) throw apiError(409, '다른 관리자가 변경했습니다. 새로고침 후 다시 시도하세요.')
      const companyRevision = memory.companyRevision ?? memory.revision
      const changesCompanyMemory = fn(memory) !== false
      memory.revision++
      memory.companyRevision = companyRevision + Number(changesCompanyMemory)
      result = memory
      return { ...settings, decisionMemoryVault: seal(memory, env) }
    })
    return result
  }
  async function retrieve(featureKey) {
    const memory = await read()
    const rules = memory.cases.filter(c => !c.osSource && c.state === 'approved' && c.featureKey === featureKey)
    if (rules.length > 20) throw apiError(409, '기능별 승인 원칙은 최대 20개입니다. 오래된 원칙을 중지하세요.')
    return { revision: memory.companyRevision ?? memory.revision,
      rules: rules.map(c => ({ caseId: c.id, version: c.version, topic: c.topic, principle: c.principle })) }
  }
  function scopedCases(memory, scope) {
    return memory.cases.filter(c => c.state === 'scoped-approved' && c.osSource && sameProjectScope(c.osSource.envelope, scope))
      .sort((a, b) => a.id.localeCompare(b.id))
  }
  async function retrieveScoped(scope, allowedFeatures) {
    const selected = memory => scopedCases(memory, scope).filter(c => allowedFeatures.includes(c.featureKey))
    const cases = selected(await read())
    if (!cases.length) return []
    if (cases.length > scopedLimit) throw apiError(409, '해당 프로젝트의 승인 원칙을 정리해 주세요.')
    if (!verifyOsCandidate) throw apiError(503, '미핑 OS 원본 승인 연결이 필요합니다.')
    const verified = await Promise.all(cases.map(c => verifyOsCandidate(c.osSource.envelope)))
    const versions = items => items.map(c => [c.id, c.version])
    if (candidateHash(versions(cases)) !== candidateHash(versions(selected(await read()))))
      throw apiError(409, '조회 중 프로젝트 승인 원칙이 변경됐습니다.')
    return cases.filter((_, i) => verified[i] === true).map(c => ({
      id: c.id, version: c.version, featureKey: c.featureKey, instruction: c.principle,
    }))
  }
  async function receiveOsCandidate(envelope) {
    const id = 'case-' + envelope.exportId
    const fingerprint = candidateHash(envelope)
    await updateSettings(getClient(), workspaceId, settings => {
      const memory = decode(settings)
      const prior = memory.cases.find(item => item.id === id)
      if (prior) {
        if (prior.osSource?.fingerprint !== fingerprint)
          throw apiError(409, '이미 받은 후보와 전달 내용이 일치하지 않습니다.')
        return settings
      }
      if (memory.cases.length >= 200) throw apiError(409, '사례 저장 한도에 도달했습니다.')
      const now = new Date().toISOString()
      memory.cases.unshift({ id, featureKey: envelope.featureKey, topic: envelope.title, feedback: envelope.outcome,
        judgment: envelope.rationale, principle: envelope.candidate, runId: null, state: 'pending', version: 1,
        osSource: { envelope, fingerprint }, createdAt: now, createdBy: 'miping-os',
        history: [{ action: 'received', at: now, by: 'miping-os' }] })
      memory.companyRevision ??= memory.revision
      memory.revision++
      return { ...settings, decisionMemoryVault: seal(memory, env) }
    })
  }
  function register(app, requireAdmin) {
    app.get('/admin/decision-memory', requireAdmin, async (req, res, next) => {
      try {
        const data = await read()
        await audit({ actorId: req.adminUser.id, action: 'decision-memory.viewed', targetType: 'decision-memory', targetId: workspaceId }).catch(() => {})
        res.set('Cache-Control', 'no-store').json({ data })
      } catch (e) { next(e) }
    })
    app.post('/admin/decision-memory', requireAdmin, async (req, res, next) => {
      try {
        const { revision, featureKey, topic, feedback, judgment, principle, runId } = req.body
        if (!features.has(featureKey)) throw apiError(400, '지원하는 AI 기능을 선택하세요.')
        for (const [key, value, max] of [['topic', topic, 100], ['feedback', feedback, 1500], ['judgment', judgment, 1500], ['principle', principle, 1000]]) {
          if (typeof value !== 'string' || !value.trim() || value.length > max) throw apiError(400, `${key}: 내용을 확인하세요 (최대 ${max}자).`)
        }
        if (runId != null && !/^\d+$/.test(String(runId))) throw apiError(400, '호출 번호를 확인하세요.')
        if (runId != null) {
          const { data, error } = await getClient().from('ai_generation_runs').select('id,input_payload').eq('workspace_id', workspaceId).eq('run_type', 'llm-call').eq('id', runId).maybeSingle()
          if (error) throw error
          if (!data || data.input_payload?.featureKey !== featureKey) throw apiError(400, '이 기능에 해당하는 호출이 아닙니다.')
        }
        const id = randomUUID(), now = new Date().toISOString()
        const result = await mutate(revision, m => {
          if (m.cases.length >= 200) throw apiError(409, '사례 저장 한도(200개)에 도달했습니다. 관리자 점검이 필요합니다.')
          m.cases.unshift({ id, featureKey, topic: topic.trim(), feedback: feedback.trim(), judgment: judgment.trim(), principle: principle.trim(), runId: runId || null,
            state: 'pending', version: 1, createdAt: now, createdBy: req.adminUser.id, history: [{ action: 'proposed', at: now, by: req.adminUser.id }] })
        })
        await audit({ action: 'decision-memory.proposed', actorId: req.adminUser.id, targetType: 'decision-case', targetId: id }).catch(() => {})
        res.status(201).json({ data: result })
      } catch (e) { next(e) }
    })
    app.post('/admin/decision-memory/:id/review', requireAdmin, async (req, res, next) => {
      try {
        const { revision, action } = req.body
        if (!['approve', 'reject', 'retire', 'confirm', 'approve-scoped', 'retire-scoped'].includes(action))
          throw apiError(400, '검토 작업을 확인하세요.')
        if (action === 'confirm' || action === 'approve-scoped') {
          const current = await read()
          if (current.revision !== revision) throw apiError(409, '새로고침하고 최신 사례를 확인하세요.')
          const requiredState = action === 'confirm' ? 'pending' : 'confirmed'
          const candidate = current.cases.find(c => c.id === req.params.id && c.osSource && c.state === requiredState)
          if (!candidate) throw apiError(409, '이 검토 단계에 해당하는 미핑 OS 전달 사례를 확인하세요.')
          if (!verifyOsCandidate) throw apiError(503, '미핑 OS 원본 승인 연결이 필요합니다.')
          if (await verifyOsCandidate(candidate.osSource.envelope) !== true)
            throw apiError(409, '현재 유효한 미핑 OS 원본 승인을 확인해 주세요.')
        }
        const result = await mutate(revision, m => {
          const c = m.cases.find(c => c.id === req.params.id)
          if (!c) throw apiError(404, '사례를 찾지 못했습니다.')
          if (c.history.length >= 100) throw apiError(409, '검토 이력 한도에 도달했습니다. 새 사례로 제안하세요.')
          if (c.osSource && !['confirm', 'reject', 'approve-scoped', 'retire-scoped'].includes(action))
            throw apiError(409, '미핑 OS 전달 사례는 원본 대조 후 확인할 수 있습니다.')
          if (action === 'retire-scoped' && (!c.osSource || c.state !== 'scoped-approved'))
            throw apiError(409, '현재 적용 중인 프로젝트 원칙을 선택해 주세요.')
          if (action === 'approve-scoped' && scopedCases(m, c.osSource.envelope).length >= scopedLimit)
            throw apiError(409, '같은 범위에서 최대 4개의 프로젝트 원칙을 적용할 수 있습니다.')
          if (action === 'approve') {
            if (c.state === 'approved') throw apiError(409, '이미 승인된 원칙입니다.')
            const active = m.cases.filter(x => x.state === 'approved' && x.featureKey === c.featureKey)
            if (active.length >= 20) throw apiError(409, '기능별 최대 20개 원칙만 적용할 수 있습니다.')
            if (active.some(x => x.topic.toLowerCase() === c.topic.toLowerCase())) throw apiError(409, '같은 주제의 승인 원칙이 있습니다. 기존 원칙을 중지한 후 승인하세요.')
          }
          if (action === 'retire' && c.state !== 'approved') throw apiError(409, '승인된 원칙만 중지할 수 있습니다.')
          if (action === 'reject' && c.state !== 'pending') throw apiError(409, '검토 대기 사례만 반려할 수 있습니다.')
          c.state = { approve: 'approved', reject: 'rejected', retire: 'retired', confirm: 'confirmed',
            'approve-scoped': 'scoped-approved', 'retire-scoped': 'confirmed' }[action]
          c.version++; c.history.push({ action, at: new Date().toISOString(), by: req.adminUser.id })
          return !c.osSource
        })
        await audit({ action: `decision-memory.${action}`, actorId: req.adminUser.id, targetType: 'decision-case', targetId: req.params.id }).catch(() => {})
        res.json({ data: result })
      } catch (e) { next(e) }
    })
  }
  async function observe() {
    const memory = await read()
    return { revision: memory.companyRevision ?? memory.revision,
      states: memory.cases.filter(c => !c.osSource && c.featureKey !== 'outreach-message').map(c => ({
      id: c.id, version: c.version, status: { approved: 'approved', retired: 'revoked', pending: 'pending', rejected: 'rejected' }[c.state] || 'unknown',
    })) }
  }
  return { register, retrieve, retrieveScoped, observe, receiveOsCandidate }
}
