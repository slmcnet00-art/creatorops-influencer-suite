import { readSnapshotPages, saveSnapshotRebased, snapshotBaseline } from './snapshotTransport.js'
import { brandSnapshotSignature } from './workspaceSyncGuard.js'
import { createClient } from '@supabase/supabase-js'
import { canReadFullWorkspace, canWriteBrandWorkspace, canWriteFullWorkspace } from './workspacePermissions'
import { mergeBrandWorkspaceSnapshots } from '../shared/brandWorkspaceSnapshots.js'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
const WORKSPACE_ID = import.meta.env.VITE_WORKSPACE_ID || 'miping-main'
const APP_URL = import.meta.env.VITE_APP_URL || 'https://creatorops-influencer-suite.onrender.com'

let supabaseClient

export async function getAuthenticatedApiHeaders() {
  const client = getSupabaseClient()
  if (!client) throw new Error('운영 API를 사용하려면 로그인 설정이 필요합니다.')
  const { data, error } = await client.auth.getSession()
  if (error || !data?.session?.access_token) throw new Error('먼저 CreatorOps 계정으로 로그인해주세요.')
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` }
}

function getAuthRedirectUrl() {
  const origin = window.location.origin
  const hostname = window.location.hostname
  if (hostname === 'localhost' || hostname === '127.0.0.1') return APP_URL
  return origin || APP_URL
}

export function getBackendConfig() {
  return {
    hasSupabase: Boolean(SUPABASE_URL && SUPABASE_ANON_KEY),
    workspaceId: WORKSPACE_ID,
    apiBaseUrl: import.meta.env.VITE_CREATOROPS_API_BASE_URL || '',
  }
}

function getCreatorOpsApiUrl(path) {
  const baseUrl = import.meta.env.VITE_CREATOROPS_API_BASE_URL || ''
  if (!baseUrl) return path
  return `${baseUrl.replace(/\/$/, '')}${path}`
}

async function fetchAdminApi(path, accessToken, options = {}) {
  if (!accessToken) throw new Error('관리자 로그인 세션이 필요합니다.')
  const response = await fetch(getCreatorOpsApiUrl(path), {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.message || `관리자 API 요청 실패 (${response.status})`)
  return payload.data || {}
}

export async function loadAdminAccessMembers(accessToken) {
  return fetchAdminApi('/admin/access/members', accessToken)
}

export async function updateAdminAccessMember(accessToken, userId, patch) {
  return fetchAdminApi(`/admin/access/members/${encodeURIComponent(userId)}`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify(patch || {}),
  })
}

export async function loadAdminAuditLogs(accessToken, limit = 80) {
  return fetchAdminApi(`/admin/audit-logs?limit=${Math.min(200, Math.max(1, Number(limit) || 80))}`, accessToken)
}

export async function loadAdminJobRuns(accessToken, limit = 50) {
  return fetchAdminApi(`/admin/jobs?limit=${Math.min(200, Math.max(1, Number(limit) || 50))}`, accessToken)
}

export async function runAdminOperationJob(accessToken, jobName) {
  return fetchAdminApi(`/admin/jobs/${encodeURIComponent(jobName)}/run`, accessToken, { method: 'POST' })
}

export async function loadDataRoomApiStatus(accessToken = '') {
  try {
    if (!accessToken) return { ok: false, message: '관리자 로그인 후 API 상태를 확인할 수 있습니다.', payload: {} }
    const response = await fetch(getCreatorOpsApiUrl('/data-room/status'), { headers: { Authorization: `Bearer ${accessToken}` } })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) {
      return {
        ok: false,
        message: payload.message || `API status check failed with ${response.status}.`,
        payload,
      }
    }
    return {
      ok: Boolean(payload.ok),
      message: payload.message || '',
      payload,
    }
  } catch (error) {
    return {
      ok: false,
      message: error.message || 'Data room API status check failed.',
      payload: null,
    }
  }
}

export function getSupabaseClient() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null
  if (!supabaseClient) {
    supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  }
  return supabaseClient
}

export async function getAuthSession() {
  const supabase = getSupabaseClient()
  if (!supabase) return null
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  return data.session
}

export async function signInWithEmail(email) {
  const supabase = getSupabaseClient()
  if (!supabase) {
    return { status: 'local', message: 'Supabase env is not configured.' }
  }

  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: getAuthRedirectUrl(),
    },
  })
  if (error) throw error
  return { status: 'sent' }
}

export async function signUpWithPassword({ email, password, fullName, companyName }) {
  const supabase = getSupabaseClient()
  if (!supabase) throw new Error('Supabase 환경변수가 설정되지 않았습니다.')

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: getAuthRedirectUrl(),
      data: {
        full_name: fullName,
        company_name: companyName,
      },
    },
  })
  if (error) throw error
  return {
    session: data.session,
    user: data.user,
    needsEmailConfirmation: !data.session,
  }
}

export async function signInWithPassword({ email, password }) {
  const supabase = getSupabaseClient()
  if (!supabase) throw new Error('Supabase 환경변수가 설정되지 않았습니다.')
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
  return data
}

export async function requestPasswordReset(email) {
  const supabase = getSupabaseClient()
  if (!supabase) throw new Error('Supabase 환경변수가 설정되지 않았습니다.')
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${getAuthRedirectUrl().replace(/\/$/, '')}/reset-password`,
  })
  if (error) throw error
  return { status: 'sent' }
}

export async function updateCurrentUserPassword(password) {
  const supabase = getSupabaseClient()
  if (!supabase) throw new Error('Supabase 환경변수가 설정되지 않았습니다.')
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
  const { data, error: sessionError } = await supabase.auth.getSession()
  if (sessionError) throw sessionError
  return data.session
}

export async function getCurrentWorkspaceAccess() {
  const supabase = getSupabaseClient()
  if (!supabase) return { configured: false, membership: null, brands: [] }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
  if (sessionError) throw sessionError
  const user = sessionData.session?.user
  if (!user) return { configured: true, membership: null, brands: [] }

  const { data: memberships, error: membershipError } = await supabase
    .from('workspace_members')
    .select('workspace_id, user_id, role, status, invited_email')
    .eq('workspace_id', WORKSPACE_ID)
    .eq('user_id', user.id)
    .limit(1)
  if (membershipError) throw membershipError

  const membership = memberships?.[0] || null
  if (!membership || membership.status !== 'active') {
    return { configured: true, membership, brands: [], user }
  }

  if (membership.role === 'Owner' || membership.role === 'Admin') {
    return { configured: true, membership, brands: ['*'], user }
  }

  const { data: brandRows, error: brandError } = await supabase
    .from('brand_memberships')
    .select('brand_id, role, status')
    .eq('workspace_id', WORKSPACE_ID)
    .eq('user_id', user.id)
    .eq('status', 'active')
  if (brandError) throw brandError

  return {
    configured: true,
    membership,
    brands: (brandRows || []).map((row) => row.brand_id),
    user,
  }
}

export async function signOut() {
  const supabase = getSupabaseClient()
  if (!supabase) return { status: 'local' }
  const { error } = await supabase.auth.signOut()
  if (error) throw error
  return { status: 'signed_out' }
}

export function onAuthStateChange(callback) {
  const supabase = getSupabaseClient()
  if (!supabase) return () => {}
  const { data } = supabase.auth.onAuthStateChange((event, session) => callback(event, session))
  return () => data.subscription.unsubscribe()
}

async function ensureWorkspaceMembership(supabase) {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
  if (sessionError) throw sessionError
  const user = sessionData.session?.user
  if (!user) return { status: 'anonymous' }

  const { data: member, error: memberError } = await supabase
    .from('workspace_members')
    .select('workspace_id,user_id,role,status')
    .eq('workspace_id', WORKSPACE_ID)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle()
  if (memberError) throw memberError
  if (!member) return { status: 'forbidden', user }

  return { status: 'ready', user, member }
}

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const parsed = Number(String(value).replace(/[^\d.-]/g, ''))
  return Number.isFinite(parsed) ? parsed : null
}

function getUtmParam(log = {}, key) {
  return log[key] || log.utmParams?.[key] || ''
}

function toIsoTimestamp(value) {
  if (!value) return new Date().toISOString()
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return new Date().toISOString()
  return parsed.toISOString()
}

function toUtmStatus(value, hasContentUrl = false) {
  const allowedStatuses = new Set(['link_created', 'content_attached', 'paused', 'archived'])
  if (allowedStatuses.has(value)) return value
  return hasContentUrl ? 'content_attached' : 'link_created'
}

function normalizeUtmTrackingRow(log = {}, index = 0) {
  const campaignId = log.campaignId || log.campaign_id || ''
  const creatorId = log.creatorId || log.creator_id || ''
  const shortCode = log.shortCode || log.short_code || ''
  const id = log.id || `utm-${campaignId || 'campaign'}-${creatorId || index}-${shortCode || index}`
  const createdAt = toIsoTimestamp(log.createdAt || log.created_at)
  const updatedAt = toIsoTimestamp(log.updatedAt || log.updated_at || createdAt)
  const contentUrl = log.contentUrl || log.content_url || ''

  return {
    id,
    workspace_id: WORKSPACE_ID,
    raw_source_id: log.rawId || log.raw_source_id || 'RAW-INT-UTM-001',
    brand_id: log.brandId || log.brand_id || null,
    brand_name: log.brandName || log.brand_name || null,
    campaign_id: campaignId || null,
    campaign_name: log.campaignName || log.campaign_name || null,
    creator_id: creatorId || null,
    creator_name: log.creatorName || log.creator_name || null,
    creator_handle: log.creatorHandle || log.creator_handle || null,
    platform: log.platform || null,
    platform_slug: log.platformSlug || log.platform_slug || null,
    short_code: shortCode || null,
    short_url: log.shortUrl || log.short_url || null,
    original_utm_url: log.originalUrl || log.original_utm_url || null,
    destination_url: log.destination || log.destination_url || null,
    landing_url: log.landingUrl || log.landing_url || log.destination || log.destination_url || null,
    coupon_code: log.couponCode || log.coupon_code || null,
    utm_source: getUtmParam(log, 'utm_source') || null,
    utm_medium: getUtmParam(log, 'utm_medium') || 'influencer',
    utm_campaign: getUtmParam(log, 'utm_campaign') || null,
    utm_content: getUtmParam(log, 'utm_content') || null,
    content_url: contentUrl || null,
    content_title: log.contentTitle || log.content_title || null,
    content_status: log.contentStatus || log.content_status || (contentUrl ? 'registered' : null),
    content_metrics_source: log.contentMetricsSource || log.content_metrics_source || null,
    cost: toNumberOrNull(log.cost ?? log.creator_cost),
    status: toUtmStatus(log.status, Boolean(contentUrl)),
    payload: log,
    created_at: createdAt,
    updated_at: updatedAt,
  }
}

async function syncUtmTrackingRowsForWorkspace(supabase, workspace = {}, previous) {
  const before = new Map((previous?.utmTrackingLogs || []).map((log, index) => [String(log.id ?? `legacy-index:${index}`), JSON.stringify(log)]))
  const logs = Array.isArray(workspace.utmTrackingLogs) ? workspace.utmTrackingLogs : []
  const rows = logs.flatMap((log, index) => before.get(String(log.id ?? `legacy-index:${index}`)) === JSON.stringify(log) ? [] : [normalizeUtmTrackingRow(log, index)])

  for (let index = 0; index < rows.length; index += 500) {
    const { error } = await supabase.from('utm_tracking_rows').upsert(rows.slice(index, index + 500), { onConflict: 'id' })
    if (error) throw error
  }

  // Logs removed in the app are removed from the table too. Only logs with their own id are
  // tracked; position-based legacy ids are not stable enough to delete by.
  const currentIds = new Set(logs.filter((log) => log.id != null).map((log, index) => normalizeUtmTrackingRow(log, index).id))
  const removedIds = (previous?.utmTrackingLogs || [])
    .filter((log) => log.id != null)
    .map((log, index) => normalizeUtmTrackingRow(log, index).id)
    .filter((id) => !currentIds.has(id))
  for (let index = 0; index < removedIds.length; index += 200) {
    const { error } = await supabase.from('utm_tracking_rows').delete().eq('workspace_id', WORKSPACE_ID).in('id', removedIds.slice(index, index + 200))
    if (error) throw error
  }

  return { status: 'synced', rowCount: rows.length, removedCount: removedIds.length }
}

function getWorkspaceCreators(workspace = {}) {
  const creators = Array.isArray(workspace.creators) ? workspace.creators : []
  const recommendations = Array.isArray(workspace.recommendations) ? workspace.recommendations : []
  const merged = new Map()

  ;[...creators, ...recommendations].forEach((creator, index) => {
    if (!creator) return
    const id = String(creator.id || creator.creatorId || creator.handle || creator.profileUrl || `creator-${index}`)
    merged.set(id, { ...(merged.get(id) || {}), ...creator, id })
  })

  return [...merged.values()]
}

function normalizePlatform(value) {
  const platform = String(value || '').trim()
  return platform || null
}

function normalizeSnapshotSourceType(value) {
  const allowed = new Set([
    'api_direct',
    'api_authorized',
    'public_snapshot',
    'manual',
    'calculated',
    'ai_derived',
  ])
  return allowed.has(value) ? value : 'manual'
}

// Replaces the generated rows of the given creators. New rows are written first and the older
// generation is removed afterwards, so a failure part-way leaves the previous rows in place
// rather than an empty table. Row ids only grow, so "older than this write" is `id < first new id`;
// when two saves overlap, the later write survives.
async function replaceWorkspaceGeneratedRows(supabase, table, rows, creatorIds) {
  if (!creatorIds.length) return
  let firstNewId = null
  for (let index = 0; index < rows.length; index += 500) {
    const { data, error } = await supabase.from(table).insert(rows.slice(index, index + 500)).select('id')
    if (error) throw error
    for (const row of data || []) if (firstNewId === null || row.id < firstNewId) firstNewId = row.id
  }
  // Inserted rows whose ids could not be read back must not be mistaken for the old generation.
  if (rows.length && firstNewId === null) throw new Error(`Could not confirm new ${table} rows; previous rows were kept.`)

  for (let index = 0; index < creatorIds.length; index += 200) {
    let query = supabase.from(table).delete()
      .eq('workspace_id', WORKSPACE_ID).contains('metadata', { syncSource: 'workspace_snapshot' })
    if (firstNewId !== null) query = query.lt('id', firstNewId)
    const { error: deleteError } = await query.in('creator_id', creatorIds.slice(index, index + 200))
    if (deleteError) throw deleteError
  }
}

async function syncCreatorOperationsForWorkspace(supabase, workspace = {}, previous) {
  const old = new Map(getWorkspaceCreators(previous || {}).map(creator => [String(creator.id), JSON.stringify(creator)]))
  const current = getWorkspaceCreators(workspace)
  const currentIds = new Set(current.map(creator => String(creator.id)))
  const creators = current.filter(creator => !previous || previous.activeBrandId !== workspace.activeBrandId || old.get(String(creator.id)) !== JSON.stringify(creator))
  const changedIds = [...creators.map(creator => String(creator.id)), ...[...old.keys()].filter(id => !currentIds.has(id))]
  const contactRows = []
  const rateRows = []
  const today = new Date().toISOString().slice(0, 10)

  creators.forEach((creator) => {
    const creatorId = String(creator.id)
    // A creator without a brand stays unassigned; whoever happens to be saving does not own it.
    const brandId = creator.brandId || null
    const profileUrl = creator.profileUrl || creator.sourceUrl || ''
    const email = creator.contactEmail || creator.email || ''

    if (email) {
      contactRows.push({
        workspace_id: WORKSPACE_ID,
        brand_id: brandId,
        creator_id: creatorId,
        contact_type: 'email',
        contact_value: email,
        source_url: profileUrl || null,
        verification_status: creator.emailVerified ? 'verified' : 'unverified',
        verified_at: creator.emailVerified ? new Date().toISOString() : null,
        metadata: {
          syncSource: 'workspace_snapshot',
          platform: creator.platform || null,
          handle: creator.handle || null,
        },
      })
    }

    if (profileUrl) {
      const platform = String(creator.platform || '').toLowerCase()
      const contactType = platform.includes('instagram')
        ? 'instagram_dm'
        : platform.includes('tiktok')
          ? 'tiktok_dm'
          : platform.includes('youtube')
            ? 'youtube_profile'
            : 'other'
      contactRows.push({
        workspace_id: WORKSPACE_ID,
        brand_id: brandId,
        creator_id: creatorId,
        contact_type: contactType,
        contact_value: profileUrl,
        source_url: profileUrl,
        verification_status: 'unverified',
        metadata: {
          syncSource: 'workspace_snapshot',
          platform: creator.platform || null,
          handle: creator.handle || null,
        },
      })
    }

    const estimated = toNumberOrNull(
      creator.estimatedPrice ?? creator.estimatedCost ?? creator.unitPrice ?? creator.price,
    )
    const agreed = toNumberOrNull(
      creator.actualPrice ?? creator.agreedAmount ?? creator.contractAmount,
    )
    if (estimated !== null || agreed !== null) {
      rateRows.push({
        workspace_id: WORKSPACE_ID,
        brand_id: brandId,
        creator_id: creatorId,
        platform: normalizePlatform(creator.platform),
        content_format: creator.contentFormat || creator.format || null,
        currency: creator.currency || 'KRW',
        estimated_min: toNumberOrNull(creator.estimatedMin) ?? estimated,
        estimated_max: toNumberOrNull(creator.estimatedMax) ?? estimated,
        agreed_amount: agreed,
        rate_source:
          agreed !== null
            ? creator.rateSource === 'contract' || creator.rateSource === 'creator_quote'
              ? creator.rateSource
              : 'manual'
            : 'calculated',
        effective_from: creator.rateEffectiveFrom || today,
        effective_to: creator.rateEffectiveTo || null,
        calculation_version: creator.rateCalculationVersion || 'workspace-v1',
        source_raw_ids: Array.isArray(creator.rateSourceRawIds) ? creator.rateSourceRawIds : [],
        metadata: {
          syncSource: 'workspace_snapshot',
          handle: creator.handle || null,
          displayName: creator.name || null,
          effectivePrice: agreed ?? estimated,
          rateFormula: creator.rateFormula || null,
          rateFactors: creator.rateFactors || null,
          rateHistory: Array.isArray(creator.rateHistory) ? creator.rateHistory.slice(-20) : [],
          rateUpdatedAt: creator.rateUpdatedAt || null,
        },
      })
    }
  })

  await replaceWorkspaceGeneratedRows(supabase, 'creator_contact_points', contactRows, changedIds)
  await replaceWorkspaceGeneratedRows(supabase, 'creator_rates', rateRows, changedIds)

  return {
    status: 'synced',
    contactRowCount: contactRows.length,
    rateRowCount: rateRows.length,
  }
}

async function getRawWriteContext() {
  const supabase = getSupabaseClient()
  if (!supabase) return { status: 'local', supabase: null }

  const membership = await ensureWorkspaceMembership(supabase)
  if (membership.status === 'anonymous') {
    return { status: 'auth_required', supabase: null }
  }
  if (membership.status === 'forbidden') {
    return { status: 'forbidden', supabase: null }
  }

  return { status: 'ready', supabase }
}

export async function saveCreatorProfileRawSnapshot(snapshot = {}) {
  const context = await getRawWriteContext()
  if (context.status !== 'ready') return { status: context.status }

  const { error } = await context.supabase.from('creator_profile_snapshots').insert({
    workspace_id: WORKSPACE_ID,
    brand_id: snapshot.brandId || null,
    creator_id: String(snapshot.creatorId || snapshot.id || ''),
    platform: normalizePlatform(snapshot.platform) || 'unknown',
    handle: snapshot.handle || null,
    profile_url: snapshot.profileUrl || snapshot.sourceUrl || null,
    display_name: snapshot.name || snapshot.displayName || null,
    bio: snapshot.bio || null,
    profile_image_url: snapshot.avatar || snapshot.profileImageUrl || null,
    followers_count: toNumberOrNull(snapshot.followers),
    subscribers_count: toNumberOrNull(snapshot.subscribers),
    content_count: toNumberOrNull(snapshot.contentCount),
    total_views: toNumberOrNull(snapshot.totalViews),
    country_code: snapshot.country || null,
    source_type: normalizeSnapshotSourceType(snapshot.sourceType),
    source_provider: snapshot.sourceProvider || null,
    source_url: snapshot.sourceUrl || snapshot.profileUrl || null,
    confidence_score: toNumberOrNull(snapshot.confidence),
    collected_at: snapshot.collectedAt || new Date().toISOString(),
    raw_payload: snapshot.rawPayload || snapshot,
  })

  if (error) throw error
  return { status: 'saved' }
}

export async function saveContentMetricRawSnapshot(snapshot = {}) {
  const context = await getRawWriteContext()
  if (context.status !== 'ready') return { status: context.status }
  const contentUrl = snapshot.contentUrl || snapshot.url
  if (!contentUrl) return { status: 'invalid', message: 'A content URL is required.' }

  const { error } = await context.supabase.from('content_metric_snapshots').insert({
    workspace_id: WORKSPACE_ID,
    brand_id: snapshot.brandId || null,
    campaign_id: snapshot.campaignId || null,
    creator_id: snapshot.creatorId ? String(snapshot.creatorId) : null,
    content_id: String(snapshot.contentId || snapshot.id || contentUrl),
    platform: normalizePlatform(snapshot.platform) || 'unknown',
    content_url: contentUrl,
    published_at: snapshot.publishedAt || null,
    measured_at: snapshot.collectedAt || snapshot.measuredAt || new Date().toISOString(),
    views: toNumberOrNull(snapshot.views),
    likes: toNumberOrNull(snapshot.likes),
    comments: toNumberOrNull(snapshot.comments),
    shares: toNumberOrNull(snapshot.shares),
    saves: toNumberOrNull(snapshot.saves),
    conversions: toNumberOrNull(snapshot.conversions),
    revenue: toNumberOrNull(snapshot.revenue),
    source_type: normalizeSnapshotSourceType(snapshot.sourceType),
    source_provider: snapshot.sourceProvider || null,
    source_url: snapshot.sourceUrl || contentUrl,
    confidence_score: toNumberOrNull(snapshot.confidence),
    raw_payload: snapshot.rawPayload || snapshot,
  })

  if (error) throw error
  return { status: 'saved' }
}

async function readBrandSnapshotPages(supabase) {
  const { data, error } = await supabase.from('brand_scoped_snapshots').select('brand_id,updated_at').eq('workspace_id', WORKSPACE_ID).order('brand_id')
  if (error) throw error
  const snapshots = []
  for (const row of data || []) {
    const snapshot = await readSnapshotPages(supabase, 'brand_scoped_snapshots', { workspace_id: WORKSPACE_ID, brand_id: row.brand_id }, row.updated_at)
    if (snapshot) snapshots.push({ ...snapshot, brand_id: row.brand_id })
  }
  return snapshots
}

export async function loadCloudWorkspace() {
  const supabase = getSupabaseClient()
  if (!supabase) {
    return { status: 'local', workspace: null, message: 'Supabase env is not configured.' }
  }

  const membership = await ensureWorkspaceMembership(supabase)
  if (membership.status === 'anonymous') {
    return { status: 'auth_required', workspace: null, message: 'Sign in to load the shared workspace.' }
  }
  if (membership.status === 'forbidden') {
    return { status: 'forbidden', workspace: null, message: 'This account has not been granted access to the workspace.' }
  }
  if (!canReadFullWorkspace(membership.member?.role)) {
    return {
      status: 'restricted',
      workspace: null,
      updatedAt: null,
      message: 'This account uses brand-scoped workspace snapshots only.',
    }
  }

  const data = await readSnapshotPages(supabase, 'workspace_snapshots', { workspace_id: WORKSPACE_ID })
  const snapshots = await readBrandSnapshotPages(supabase)
  return {
    status: data?.payload || snapshots?.length ? 'loaded' : 'empty',
    workspace: data?.payload || snapshots?.length ? mergeBrandWorkspaceSnapshots(data?.payload || {}, snapshots || []) : null,
    updatedAt: data?.updated_at ?? null,
  }
}

export async function saveCloudWorkspace(workspace, options = {}) {
  const supabase = getSupabaseClient()
  if (!supabase) {
    return { status: 'local', message: 'Supabase env is not configured.' }
  }

  const membership = await ensureWorkspaceMembership(supabase)
  if (membership.status === 'anonymous') {
    return { status: 'auth_required', message: 'Sign in to save the shared workspace.' }
  }
  if (membership.status === 'forbidden') {
    return { status: 'forbidden', message: 'This account cannot save this workspace.' }
  }
  if (!canWriteFullWorkspace(membership.member?.role)) {
    return { status: 'forbidden', message: 'Only Owner or Admin can save the full workspace snapshot.' }
  }

  const expectedUpdatedAt = options.expectedUpdatedAt || null
  const previous = snapshotBaseline(supabase, { workspace_id: WORKSPACE_ID }, expectedUpdatedAt)
  const saved = await saveSnapshotRebased(supabase, 'workspace_snapshots', { workspace_id: WORKSPACE_ID }, workspace, expectedUpdatedAt)
  if (saved.status === 'forbidden') return { ...saved, workspace: saved.payload }
  if (saved.status !== 'saved') return { ...saved, workspace: saved.payload, message: '동시에 같은 항목이 수정되었습니다. 내 변경사항을 보존했습니다. '+(saved.conflicts?.slice(0,8).join(', ') || saved.reason || '기준 버전 확인 필요') }
  workspace = saved.payload
  const updatedAt = saved.updatedAt

  let dataRoomRawSync
  let creatorOperationsSync
  try {
    dataRoomRawSync = await syncUtmTrackingRowsForWorkspace(supabase, workspace, previous)
  } catch (syncError) {
    dataRoomRawSync = {
      status: 'failed',
      rowCount: Array.isArray(workspace?.utmTrackingLogs) ? workspace.utmTrackingLogs.length : 0,
      message: syncError.message || 'UTM raw sync failed.',
    }
  }

  try {
    creatorOperationsSync = await syncCreatorOperationsForWorkspace(supabase, workspace, previous)
  } catch (syncError) {
    creatorOperationsSync = {
      status: 'failed',
      contactRowCount: 0,
      rateRowCount: 0,
      message: syncError.message || 'Creator operations raw sync failed.',
    }
  }

  return { status: 'saved', updatedAt, workspace, dataRoomRawSync, creatorOperationsSync }
}

export function watchCloudWorkspace(callback, options = {}) {
  const supabase = getSupabaseClient()
  if (!supabase) return () => {}

  let stopped = false
  let inFlight = false
  let lastUpdatedAt = options.after || ''
  const intervalMs = Math.max(5000, Number(options.intervalMs) || 10000)

  async function poll() {
    if (stopped || inFlight || options.isSaving?.()) return
    inFlight = true
    try { await pollOnce() }
    catch (error) { if (!stopped) callback({ status: 'error', error }) }
    finally { inFlight = false }
  }

  async function pollOnce() {
    if (stopped) return
    const { data, error } = await supabase
      .from('workspace_snapshots')
      .select('updated_at')
      .eq('workspace_id', WORKSPACE_ID)
      .maybeSingle()
    if (stopped) return
    if (error) {
      callback({ status: 'error', error })
      return
    }
    if (data?.updated_at && data.updated_at !== lastUpdatedAt && data.updated_at !== options.getAcknowledgedVersion?.()) {
      const { data: current, error: payloadError } = await readSnapshotPages(supabase, 'workspace_snapshots', { workspace_id: WORKSPACE_ID }).then(data => ({ data }), error => ({ error }))
      if (stopped) return
      if (payloadError) { callback({ status: 'error', error: payloadError }); return }
      if (!current?.updated_at || current.updated_at === options.getAcknowledgedVersion?.()) return
      const { data: snapshots, error: snapshotsError } = await readBrandSnapshotPages(supabase).then(data => ({ data }), error => ({ error }))
      if (stopped) return
      if (snapshotsError) { callback({ status: 'error', error: snapshotsError }); return }
      if (options.isSaving?.()) return
      lastUpdatedAt = current.updated_at
      callback({ status: 'updated', workspace: mergeBrandWorkspaceSnapshots(current.payload || {}, snapshots || []), updatedAt: current.updated_at })
    }
  }

  const timer = window.setInterval(poll, intervalMs)
  return () => {
    stopped = true
    window.clearInterval(timer)
  }
}

export async function loadBrandCloudWorkspaces() {
  const supabase = getSupabaseClient()
  if (!supabase) return { status: 'local', snapshots: [], message: 'Supabase env is not configured.' }

  const membership = await ensureWorkspaceMembership(supabase)
  if (membership.status === 'anonymous') {
    return { status: 'auth_required', snapshots: [], message: 'Sign in to load shared brand data.' }
  }
  if (membership.status === 'forbidden') {
    return { status: 'forbidden', snapshots: [], message: 'This account has no workspace access.' }
  }

  const data = await readBrandSnapshotPages(supabase)
  return { status: data.length ? 'loaded' : 'empty', snapshots: data }

}

export async function saveBrandCloudWorkspace(brandId, payload, options = {}) {
  const supabase = getSupabaseClient()
  if (!supabase) return { status: 'local', message: 'Supabase env is not configured.' }
  if (!brandId) return { status: 'invalid', message: 'A brand ID is required.' }

  const membership = await ensureWorkspaceMembership(supabase)
  if (membership.status === 'anonymous') {
    return { status: 'auth_required', message: 'Sign in to save shared brand data.' }
  }
  if (membership.status === 'forbidden') {
    return { status: 'forbidden', message: 'This account cannot save this workspace.' }
  }
  if (!canWriteBrandWorkspace(membership.member?.role)) {
    return { status: 'forbidden', message: 'This role has read-only access to brand data.' }
  }

  const saved = await saveSnapshotRebased(supabase, 'brand_scoped_snapshots', { workspace_id: WORKSPACE_ID, brand_id: brandId }, payload, options.expectedUpdatedAt || null)
  return { ...saved, brandId }
}

export function watchBrandCloudWorkspaces(callback, options = {}) {
  const supabase = getSupabaseClient()
  if (!supabase) return () => {}

  let stopped = false
  let inFlight = false
  let lastVersion = options.after || ''
  const intervalMs = Math.max(5000, Number(options.intervalMs) || 10000)

  async function poll() {
    if (stopped || inFlight || options.isSaving?.()) return
    inFlight = true
    try { await pollOnce() }
    catch (error) { if (!stopped) callback({ status: 'error', error }) }
    finally { inFlight = false }
  }

  async function pollOnce() {
    if (stopped) return
    const { data, error } = await supabase
      .from('brand_scoped_snapshots')
      .select('brand_id,updated_at')
      .eq('workspace_id', WORKSPACE_ID)
      .order('brand_id')
    if (stopped) return
    if (error) {
      callback({ status: 'error', error })
      return
    }

    const snapshots = data || []
    const version = brandSnapshotSignature(Object.fromEntries(snapshots.map((item) => [String(item.brand_id), item.updated_at])))
    if (version === options.getAcknowledgedVersion?.()) { lastVersion = version; return }
    if (version && version !== lastVersion) {
      const { data: payloads, error: payloadError } = await readBrandSnapshotPages(supabase).then(data => ({ data }), error => ({ error }))
      if (stopped) return
      if (payloadError) { callback({ status: 'error', error: payloadError }); return }
      const freshVersion = brandSnapshotSignature(Object.fromEntries((payloads || []).map(item => [String(item.brand_id), item.updated_at])))
      if (options.isSaving?.()) return
      lastVersion = freshVersion
      if (freshVersion === options.getAcknowledgedVersion?.()) return
      callback({ status: 'updated', snapshots: payloads || [], version: freshVersion })
    }
  }

  const timer = window.setInterval(poll, intervalMs)
  return () => {
    stopped = true
    window.clearInterval(timer)
  }
}

const RAW_STATUS_TO_DB = {
  정상: 'ok',
  지연: 'delayed',
  오류: 'error',
  중단: 'paused',
  미수집: 'not_collected',
  부분수집: 'partial',
  '검증 필요': 'needs_review',
}

const METRIC_STATUS_TO_DB = {
  정상: 'ok',
  지연: 'delayed',
  오류: 'error',
  '검증 필요': 'needs_review',
}

function toScopeValue(scope) {
  return scope === '내부' ? 'internal' : 'external'
}

function toRawStatusValue(status) {
  return RAW_STATUS_TO_DB[status] || 'needs_review'
}

function toMetricStatusValue(status) {
  return METRIC_STATUS_TO_DB[status] || 'needs_review'
}

function createImportId(reportType, fileName = '') {
  const seed = `${reportType}-${fileName}-${Date.now()}-${Math.random().toString(36).slice(2)}`
  return seed.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120)
}

function createSourceKey(payload = {}) {
  const preferredKeys = [
    'url',
    'URL',
    'Video URL',
    '영상 URL',
    'Channel URL',
    '채널 URL',
    'Influencer',
    '인플루언서',
    'Creator',
    '크리에이터',
    'Brand',
    '브랜드',
    'Title',
    '제목',
  ]
  const value = preferredKeys.map((key) => payload[key]).find(Boolean)
  if (value) return String(value).slice(0, 500)
  return Object.values(payload).filter(Boolean).slice(0, 3).join(' | ').slice(0, 500)
}

export async function syncDataRoomRegistry(rawData = [], metrics = []) {
  const supabase = getSupabaseClient()
  if (!supabase) {
    return { status: 'local', message: 'Supabase env is not configured.' }
  }

  const membership = await ensureWorkspaceMembership(supabase)
  if (membership.status === 'anonymous') {
    return { status: 'auth_required', message: 'Sign in to sync the data room registry.' }
  }

  const now = new Date().toISOString()
  const rawRows = rawData.map((item) => ({
    id: item.id,
    workspace_id: WORKSPACE_ID,
    scope: toScopeValue(item.scope),
    category: item.category,
    name: item.name,
    description: item.description || '',
    collection_method: item.method || '',
    collection_cycle: item.cycle || '',
    source_location: item.sourceLocation || '',
    storage_location: item.storageLocation || '',
    dashboard_area: item.dashboardArea || '',
    owner_dept: item.ownerDept || '',
    ops_owner: item.opsOwner || '',
    tech_owner: item.techOwner || '',
    status: toRawStatusValue(item.status),
    quality_issue: item.qualityIssue || '',
    log_location: item.logLocation || '',
    active: item.status !== '중단',
    metadata: {
      purpose: item.purpose || '',
      nextCollectionAt: item.nextCollectionAt || item.nextCollectAt || '',
      lastCollectedAt: item.lastCollectedAt || '',
      metricIds: item.metricIds || [],
      schemaFields: item.schemaFields || [],
      notes: item.notes || item.note || item.memo || '',
    },
    updated_at: now,
  }))

  if (rawRows.length) {
    const { error } = await supabase.from('raw_data_sources').upsert(rawRows, { onConflict: 'id' })
    if (error) throw error
  }

  const metricRows = metrics.map((item) => ({
    id: item.id,
    workspace_id: WORKSPACE_ID,
    scope: toScopeValue(item.scope),
    bundle: item.bundle,
    name: item.name,
    description: item.description || '',
    formula: item.formula || '',
    raw_source_ids: item.rawIds || [],
    period: item.period || '',
    refresh_cycle: item.refreshCycle || item.cycle || '',
    display_location: item.displayLocation || '',
    interpretation: item.interpretation || '',
    outlier_rule: item.outlierRule || '',
    reliability: item.reliability || '',
    owner_dept: item.ownerDept || '',
    status: toMetricStatusValue(item.status),
    metadata: {
      rawNames: item.rawNames || [],
      notes: item.notes || item.memo || '',
    },
    updated_at: now,
  }))

  if (metricRows.length) {
    const { error } = await supabase.from('metric_definitions').upsert(metricRows, { onConflict: 'id' })
    if (error) throw error
  }

  return { status: 'synced', rawCount: rawRows.length, metricCount: metricRows.length, updatedAt: now }
}

export async function importExternalReport({ reportType = 'custom', sourceName = 'External report', originalFileName = '', rawSourceId = null, sheets = [] }) {
  const supabase = getSupabaseClient()
  if (!supabase) {
    return { status: 'local', message: 'Supabase env is not configured.' }
  }

  const membership = await ensureWorkspaceMembership(supabase)
  if (membership.status === 'anonymous') {
    return { status: 'auth_required', message: 'Sign in to import external reports.' }
  }

  const importId = createImportId(reportType, originalFileName)
  const rowCount = sheets.reduce((total, sheet) => total + sheet.rows.length, 0)
  const startedAt = new Date().toISOString()

  const { error: importError } = await supabase.from('external_report_imports').insert({
    id: importId,
    workspace_id: WORKSPACE_ID,
    report_type: reportType,
    source_name: sourceName,
    original_file_name: originalFileName,
    imported_by: membership.user.id,
    status: 'parsing',
    row_count: 0,
    sheet_count: sheets.length,
    parse_summary: {
      sheetNames: sheets.map((sheet) => sheet.sheetName),
      startedAt,
    },
  })
  if (importError) throw importError

  const rows = sheets.flatMap((sheet) =>
    sheet.rows.map((row) => ({
      workspace_id: WORKSPACE_ID,
      import_id: importId,
      raw_source_id: rawSourceId,
      report_type: reportType,
      sheet_name: sheet.sheetName,
      row_index: row.rowIndex,
      source_key: row.sourceKey || createSourceKey(row.payload),
      payload: row.payload,
      normalized_type: row.normalizedType || null,
      normalized_ref: row.normalizedRef || null,
      quality_status: row.qualityStatus || 'needs_review',
      quality_notes: row.qualityNotes || 'Imported from external monitoring report; normalization pending.',
    })),
  )

  for (let index = 0; index < rows.length; index += 500) {
    const { error: rowError } = await supabase.from('external_report_rows').insert(rows.slice(index, index + 500))
    if (rowError) throw rowError
  }

  const parsedAt = new Date().toISOString()
  const { error: updateError } = await supabase
    .from('external_report_imports')
    .update({
      status: 'parsed',
      row_count: rowCount,
      sheet_count: sheets.length,
      parse_summary: {
        sheetNames: sheets.map((sheet) => sheet.sheetName),
        rowCounts: Object.fromEntries(sheets.map((sheet) => [sheet.sheetName, sheet.rows.length])),
        parsedAt,
      },
      parsed_at: parsedAt,
    })
    .eq('id', importId)
  if (updateError) throw updateError

  const metricByReportType = {
    video_monitor_workbench: 'MET-EXT-WB-001',
  }
  const metricId = metricByReportType[reportType]
  if (metricId && rowCount) {
    await supabase.from('metric_snapshots').insert({
      workspace_id: WORKSPACE_ID,
      metric_id: metricId,
      dimension: {
        importId,
        reportType,
        sourceName,
        originalFileName,
      },
      value: rowCount,
      value_json: {
        sheetCount: sheets.length,
        rowCount,
      },
      raw_source_ids: rawSourceId ? [rawSourceId] : [],
      status: 'needs_review',
      notes: 'External report import row count snapshot. Detailed metric normalization should run after schema validation.',
    })
  }

  return { status: 'imported', importId, rowCount, sheetCount: sheets.length, parsedAt }
}

export async function loadExternalSearchEvents(limit = 20) {
  const supabase = getSupabaseClient()
  if (!supabase) {
    return { status: 'local', events: [], message: 'Supabase env is not configured.' }
  }

  const membership = await ensureWorkspaceMembership(supabase)
  if (membership.status === 'anonymous') {
    return { status: 'auth_required', events: [], message: 'Sign in to load external API events.' }
  }

  const { data, error } = await supabase
    .from('external_search_events')
    .select('id,raw_source_id,provider,endpoint,query,platform,country,result_count,status,error_message,created_at')
    .eq('workspace_id', WORKSPACE_ID)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) throw error
  return { status: 'loaded', events: data || [] }
}
