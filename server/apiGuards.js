import { createHash, timingSafeEqual } from 'node:crypto'

const OPERATOR_ROLES = ['Owner', 'Admin', 'Manager', 'Marketer']
const RESEARCH_ROLES = [...OPERATOR_ROLES, 'Analyst']
const SERVICE_ROLES = new Set(['OSService', 'OSDiscoveryRead'])

// Cost-bearing routes. Generation is limited to operators; read-style lookups also allow analysts.
const ROUTE_ROLES = [
  ['/ai/policy-status', null], // version metadata every member's client reads
  ['/ai/', OPERATOR_ROLES],
  ['/discovery/', RESEARCH_ROLES],
  ['/references/search', RESEARCH_ROLES],
  ['/youtube/channel', RESEARCH_ROLES],
  ['/public/profile-snapshot', RESEARCH_ROLES],
  ['/tracking/refresh', RESEARCH_ROLES],
]
// Avatars are fetched one per creator row, so they get their own allowance and cannot use up the
// one that sending, tracking and discovery share.
const RATE_LIMITS = [['/ai/policy-status', 240], ['/ai/', 30], ['/creators/profile-image', 600], ['', 240]]

const guardError = (status, message) => Object.assign(new Error(message), { status })

export function allowedRolesForPath(path) {
  return ROUTE_ROLES.find(([prefix]) => String(path || '').startsWith(prefix))?.[1] || null
}

export function assertApiRole(path, user) {
  const allowed = allowedRolesForPath(path)
  if (!allowed || SERVICE_ROLES.has(user?.role)) return
  if (!allowed.includes(user?.role)) throw guardError(403, 'This role cannot use this workspace feature.')
}

export function createRateLimiter({ windowMs = 60_000, now = Date.now } = {}) {
  const buckets = new Map()
  return function consume(userId, path) {
    if (!userId) return
    const [prefix, limit] = RATE_LIMITS.find(([candidate]) => String(path || '').startsWith(candidate))
    const key = `${userId}:${prefix}`, current = now()
    const recent = (buckets.get(key) || []).filter((at) => current - at < windowMs)
    if (recent.length >= limit) {
      buckets.set(key, recent)
      throw guardError(429, 'Too many requests. Please retry in a minute.')
    }
    recent.push(current)
    buckets.set(key, recent)
    if (buckets.size > 5000) for (const [bucketKey, hits] of buckets) if (!hits.some((at) => current - at < windowMs)) buckets.delete(bucketKey)
  }
}

// Constant-time comparison that works for secrets of any configured length.
export function secretsEqual(supplied, expected) {
  if (!supplied || !expected) return false
  const digest = (value) => createHash('sha256').update(String(value)).digest()
  return timingSafeEqual(digest(supplied), digest(expected))
}

// Errors raised deliberately carry a status and a caller-safe message. Anything else (database
// errors, programming faults) is an internal fault whose message must not reach the caller.
export function publicErrorBody(error) {
  const explicit = Number(error?.status)
  if (!(explicit >= 400 && explicit < 600)) {
    return { status: 500, internal: true, body: { error: 'internal_error', message: 'The server could not complete the request. Please retry shortly.' } }
  }
  return { status: explicit, internal: false, body: { error: explicit >= 500 ? 'internal_error' : 'request_error', message: error?.message || 'The request could not be processed.' } }
}

// A Map that forgets its oldest entries beyond `limit`. Re-setting a key keeps it fresh.
export function createBoundedMap(limit = 5000) {
  const map = new Map()
  return {
    get: (key) => map.get(key),
    has: (key) => map.has(key),
    delete: (key) => map.delete(key),
    get size() { return map.size },
    set(key, value) {
      map.delete(key)
      map.set(key, value)
      while (map.size > limit) map.delete(map.keys().next().value)
      return this
    },
  }
}
