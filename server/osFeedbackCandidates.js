import { createHash } from 'node:crypto'
import express from 'express'
import { apiError, matchesSecret } from './integrationStore.js'

const source = 'https://miping-os-pilot.onrender.com/api/integrations/creatorops/feedback-source-approvals'
const endpoint = '/os-bridge/v1/feedback-candidates'
const ref = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/
const projectRef = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,109}$/
const hash = /^[a-f0-9]{64}$/
const features = new Set(['creator-recommendation', 'content-guide', 'campaign-strategy'])
const outcomes = new Set(['accepted', 'rejected', 'needs_revision'])
const fields = ['schemaVersion', 'sourceSystem', 'exportId', 'projectId', 'caseId', 'caseVersion',
  'principleVersion', 'artifactVersion', 'module', 'osRunId', 'brandId', 'productId', 'market',
  'channel', 'featureKey', 'sourceSha256', 'outcome', 'title', 'candidate', 'rationale']
const privateText = /https?:\/\/|www\.|data:|file:|\b(?:sk-|ghp_|github_pat_|Bearer\s)|(?:api.?key|password|비밀번호|authorization|secret|token)\s*[:=]|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i

export const candidateHash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const matches = (value, pattern) => typeof value === 'string' && pattern.test(value)
const containsUnexpectedControl = value => [...value].some(character => {
  const code = character.charCodeAt(0)
  return code === 127 || (code < 32 && !'\t\n\r'.includes(character))
})
const wording = (value, min, max) => typeof value === 'string' && value.trim() === value &&
  value.length >= min && value.length <= max && !privateText.test(value) && !containsUnexpectedControl(value)

function credential(env, suffix, alternate) {
  const value = String(env['CREATOROPS_OS_FEEDBACK_' + suffix] ?? '').trim()
  const excluded = ['CREATOROPS_OS_FEEDBACK_' + alternate, 'CREATOROPS_OS_TOKEN',
    'CREATOROPS_DISCOVERY_READ_TOKEN', 'CREATOROPS_OBSERVATION_READ_TOKEN']
  return value.length >= 32 && value.length <= 160 && !excluded.some(key => env[key]?.trim() === value) ? value : null
}

function allowed(env, project) {
  return String(env.CREATOROPS_OS_FEEDBACK_PROJECT_IDS ?? '').split(',').some(item => item.trim() === project)
}

function normalize(body, env) {
  if (!body || typeof body !== 'object' || Object.keys(body).length !== fields.length ||
      !fields.every(field => Object.hasOwn(body, field)) ||
      body.schemaVersion !== 1 || body.sourceSystem !== 'miping-os' || body.module !== 'campaign' ||
      body.channel !== 'youtube' || !matches(body.projectId, projectRef) || !matches(body.market, /^[A-Z]{2}$/) ||
      ![body.osRunId, body.caseId, body.brandId, body.productId].every(value => matches(value, ref)) ||
      ![body.caseVersion, body.principleVersion, body.artifactVersion].every(value => Number.isSafeInteger(value) && value > 0) ||
      !matches(body.sourceSha256, hash) || !features.has(body.featureKey) || !outcomes.has(body.outcome) ||
      !wording(body.title, 2, 120) || !wording(body.candidate, 2, 1000) || !wording(body.rationale, 8, 1000)) {
    throw apiError(422, '후보 내용 또는 범위가 전달 계약과 일치하지 않습니다.')
  }
  if (!allowed(env, body.projectId)) throw apiError(403, '이 프로젝트는 피드백 수신 범위가 아닙니다.')
  if (candidateHash([body.projectId, body.caseId, body.caseVersion]) !== body.exportId)
    throw apiError(409, '후보 전달 번호가 일치하지 않습니다.')
  return Object.fromEntries(fields.map(field => [field, body[field]]))
}

export function registerOsFeedbackCandidates(app, { receive, env = process.env }) {
  app.post(endpoint, (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const token = credential(env, 'TOKEN', 'VERIFY_TOKEN')
    if (!token || !matchesSecret(req.get('Authorization'), 'Bearer ' + token))
      return next(apiError(401, '피드백 수신 인증이 필요합니다.'))
    if (!req.is('application/json')) return next(apiError(415, 'JSON 요청이 필요합니다.'))
    next()
  }, express.json({ limit: '12kb', inflate: false }), async (req, res, next) => {
    try {
      const candidate = normalize(req.body, env)
      await receive(candidate)
      res.json({ id: 'case-' + candidate.exportId, exportId: candidate.exportId,
        caseVersion: candidate.caseVersion, status: 'received_pending_review' })
    } catch (error) { next(error) }
  })
}

export function osFeedbackSourceVerifier({ env = process.env, fetcher = fetch } = {}) {
  return async function verify(envelope) {
    const token = credential(env, 'VERIFY_TOKEN', 'TOKEN')
    if (!token || !allowed(env, envelope.projectId)) throw apiError(503, '미핑 OS 원본 승인 연결이 필요합니다.')
    const url = source + '?' + new URLSearchParams({ projectId: envelope.projectId, exports: envelope.exportId })
    const { exportId, caseVersion, principleVersion, artifactVersion, title, candidate, rationale, outcome } = envelope
    const expected = {
      exportId, active: true, nativeCaseId: 'case-' + exportId, caseVersion,
      scopeSha256: candidateHash([envelope.projectId, envelope.brandId, envelope.productId, envelope.market,
        envelope.channel, envelope.module, envelope.featureKey, envelope.osRunId, envelope.sourceSha256]),
      candidateSha256: candidateHash([exportId, caseVersion, principleVersion, artifactVersion, title, candidate, rationale, outcome]),
    }
    let result
    try {
      const response = await fetcher(url, { headers: { authorization: 'Bearer ' + token }, redirect: 'error',
        signal: AbortSignal.timeout(4000) })
      if (!response.ok || !response.body) throw Error()
      const reader = response.body.getReader()
      const chunks = []
      let bytes = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        bytes += value.length
        if (bytes > 4096) { await reader.cancel(); throw Error() }
        chunks.push(value)
      }
      result = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      throw apiError(503, '미핑 OS 원본 승인을 확인할 수 없습니다.')
    }
    const approval = result?.approvals?.[0]
    if (result?.projectId !== envelope.projectId || !Array.isArray(result.approvals) || result.approvals.length !== 1 ||
        !approval || Object.keys(approval).length !== Object.keys(expected).length ||
        Object.entries(expected).some(([key, value]) => value !== approval[key])) {
      throw apiError(409, '현재 유효한 미핑 OS 원본 승인과 사례판을 확인해 주세요.')
    }
  }
}
