import { CONTENTFLOW_ORIGIN } from './contentflowOrigin.js'
import { referenceKey } from './referenceCollection.js'
import { CONTENT_METRICS, metricValue } from './contentMetricHistory.js'

// The unified workspace is the one entrance. The earlier influencer-only menu stays reachable at
// /classic during the transition and is linked from nowhere.
export function isIntegratedWorkspace(pathname = '') {
  return !/^\/classic\/?$/.test(pathname)
}

export function contentflowLink(path) {
  const origin = CONTENTFLOW_ORIGIN
  try {
    const url = new URL(path, origin)
    return url.origin === origin && !url.username && !url.password ? url.href : null
  } catch { return null }
}

export function productionQueryState(scope, loaded, pagination, continuation) {
  return { remote:loaded?._campaignScope === scope ? loaded : null, page:pagination.scope === scope ? pagination.page : 1, continuation:continuation?.scope === scope ? continuation : null }
}

export function mergeProductionPage(current, incoming, kind = 'drafts') {
  const scope = value => JSON.stringify((value.plans || []).map(p => JSON.stringify([String(p.itemId), String(p.sourceKey)])).sort())
  if (String(current.brandId) !== String(incoming.brandId) || String(current.campaignId ?? '') !== String(incoming.campaignId ?? '') || current.page !== incoming.page || scope(current) !== scope(incoming)) throw Error('기획 조회 범위가 바뀌었습니다. 새로고침해주세요.')
  const field = kind === 'posts' ? 'posts' : 'derivatives'
  const rows = new Map((current[field] || []).map(row => [String(row.id), row]))
  for (const row of incoming[field] || []) rows.set(String(row.id), row)
  return { ...incoming, plans:current.plans, references:current.references, posts:current.posts, derivatives:current.derivatives, ...(kind === 'posts' ? {nextDraftCursor:current.nextDraftCursor} : {nextPostCursor:current.nextPostCursor}), [field]:[...rows.values()] }
}

export function hasMoreProductionPages(remote = {}) {
  if (typeof remote.hasMorePlans === 'boolean' && typeof remote.hasMorePosts === 'boolean') return remote.hasMorePlans || remote.hasMorePosts
  return Math.max(remote.plans?.length || 0, remote.posts?.length || 0) >= 20
}

export function productionPostMetrics(row) {
  const metrics = row.metrics || {}
  return [['조회수',['views','view_count']],['좋아요',['likes','like_count']],['댓글',['comments','comment_count']]].map(([label,keys]) => {
    const value = keys.map(key => metrics[key]).find(v => typeof v === 'number' && Number.isFinite(v) && v >= 0)
    return {label,value:value ?? null}
  })
}

export function publicContentLink(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch { return null }
}

export function performanceObservedAt(row) {
  const value = [row.observedAt,row.sourceCollectedAtIso,row.metricsUpdatedAt,row.checkedAt,row.fetchedAt].find(stamp => typeof stamp === 'string' && /T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(stamp) && Number.isFinite(Date.parse(stamp)))
  return value ? new Date(value).toISOString() : null
}

// Summaries describe only loaded observations. Separate lanes are never a combined audience total.
export function sharedPerformanceSummary({ campaignId, trackedPosts = [], remote = {} } = {}) {
  const owned = productionBoard(remote, campaignId).flatMap(group => group.rows).filter(row => row.recordKind === 'post' && row.status === 'done').map(row => ({
    ...row, ...Object.fromEntries(productionPostMetrics(row).map((metric,index) => [CONTENT_METRICS[index],metric.value])),
    shares:row.metrics?.shares, saves:row.metrics?.saves,
  }))
  const collaboration = trackedPosts.filter(row => campaignId == null || String(row.campaignId) === String(campaignId))
  return [collaboration,owned].map((input,index) => {
    const observedAt = performanceObservedAt
    const records = new Map()
    input.forEach((row,i) => {
      const key = referenceKey(publicContentLink(row.url)) || (row.id == null ? `row:${i}` : `id:${row.id}:${row.platform || ''}`)
      const previous = records.get(key)
      if (!previous || (Date.parse(observedAt(row)) || 0) > (Date.parse(observedAt(previous)) || 0)) records.set(key,row)
    })
    const rows = [...records.values()], dates = rows.map(observedAt).filter(Boolean).map(value => Date.parse(value))
    const metrics = Object.fromEntries(CONTENT_METRICS.map(field => {
      const values = rows.map(row => metricValue(row,field)).filter(value => value !== null)
      return [field,{value:values.length ? values.reduce((sum,value) => sum + value,0) : null,known:values.length,total:rows.length}]
    }))
    return {id:index ? 'owned' : 'collaboration',count:rows.length,duplicates:input.length-rows.length,metrics,dated:dates.length,oldest:dates.length ? new Date(Math.min(...dates)).toISOString() : null,latest:dates.length ? new Date(Math.max(...dates)).toISOString() : null,linked:rows.filter(row => publicContentLink(row.url)).length}
  })
}

export const PRODUCTION_STAGES = [
  { id: 'preparing', title: '기획·제작' },
  { id: 'review', title: '검수 대기' },
  { id: 'scheduled', title: '승인·예약' },
  { id: 'published', title: '발행 완료' },
  { id: 'attention', title: '확인 필요' },
]
const states = {
  review_required: ['preparing', '제작할 기획'],
  draft: ['preparing', '초안'], draft_planned: ['preparing', '기획 저장'],
  generating: ['preparing', '생성 중'], publishing: ['scheduled', '발행 중'],
  draft_generated: ['review', '생성 초안'], asset_generated: ['review', '제작 결과'],
  draft_approved: ['scheduled', '초안 승인'], batch_scheduled: ['scheduled', '예약 등록'],
  pending: ['scheduled', '예약 대기'], done: ['published', '발행 완료'],
  failed: ['attention', '실패'], draft_hold: ['attention', '보류'],
  naver_publish_pending: ['scheduled', '네이버 발행 대기'], naver_published: ['published', '네이버 발행 완료'],
}

export function productionBoard(remote = {}, campaignId) {
  const allPlans = Array.isArray(remote.plans) ? remote.plans : []
  const allDrafts = Array.isArray(remote.derivatives) ? remote.derivatives : []
  const plans = campaignId == null ? allPlans : allPlans.filter(p => String(p.sourceKey || '').startsWith(String(campaignId) + ':'))
  const sourceKeys = new Set(plans.map(p => p.sourceKey).filter(Boolean))
  const drafts = campaignId == null ? allDrafts : allDrafts.filter(d => sourceKeys.has(d.sourceKey))
  const itemIds = new Set([...plans, ...drafts].map(r => String(r.itemId)))
  const posts = (Array.isArray(remote.posts) ? remote.posts : []).filter(p => campaignId == null || (p.sourceKey ? String(p.sourceKey).startsWith(String(campaignId)+':') : p.itemId != null && itemIds.has(String(p.itemId))))
  const rows = [...plans.map(r => ({ ...r, recordKind: 'plan', format: '공통 기획' })), ...drafts.map(r => ({ ...r, recordKind: 'draft', format: ({ shortform: '숏폼', image: '이미지·카드뉴스', article: '글' })[r.contentType] || '제작 결과' })), ...posts.map(r => ({ ...r, recordKind: 'post', format: r.platform || '발행 기록' }))]
  const seen = new Set()
  const groups = PRODUCTION_STAGES.map(stage => ({ ...stage, rows: [] }))
  for (const row of rows) {
    const key = row.recordKind + ':' + row.id
    if (seen.has(key)) continue
    seen.add(key)
    const [stage, label] = row.recordKind !== 'post' && ['pending', 'done', 'publishing'].includes(row.status)
      ? ['attention', '상태 확인 필요']
      : states[row.status] || ['attention', '상태 확인 필요']
    const sourcePlan = plans.find(plan => plan.sourceKey && plan.sourceKey === row.sourceKey)
    groups.find(g => g.id === stage).rows.push({ ...row, key, ...productionDetails(row, sourcePlan), statusLabel: label, detailUrl: contentflowLink(row.recordKind === 'post' ? '/posts/' : row.url || '/unified/') })
  }
  return groups
}

export function productionDetails(row, sourcePlan) {
  const positiveId = value => /^\d+$/.test(String(value)) && Number(value) > 0 ? String(value) : null
  const itemId = positiveId(row.itemId), parentId = positiveId(row.sourcePlanItemId) || positiveId(sourcePlan?.itemId)
  const recordLabel = itemId ? `${row.recordKind === 'plan' ? '기획' : row.recordKind === 'post' ? '연결 제작물' : '제작물'} #${itemId}` : ''
  const sourceLabel = row.recordKind !== 'plan' && parentId ? `원본 기획 #${parentId}` : ''
  const settings = row.execution || {}, conditions = []
  if ([15,30,45,60,90].includes(settings.durationSeconds)) conditions.push(`${settings.durationSeconds}초`)
  const objective = {reach:'노출·도달',conversion:'문의·구매',mixed:'노출·전환',save:'저장·공유',follow:'팔로우'}[settings.objective]
  if (typeof objective === 'string') conditions.push(objective)
  if (typeof settings.language === 'string' && /^[a-z]{2}(?:-[A-Za-z]{2})?$/.test(settings.language)) conditions.push(settings.language)
  const platforms = Array.isArray(settings.platforms) ? settings.platforms.map(p => ({youtube:'YouTube',instagram:'Instagram',tiktok:'TikTok',facebook:'Facebook',threads:'Threads'})[p]).filter(p => typeof p === 'string') : []
  if (platforms.length) conditions.push(platforms.join(' / '))
  const createdAt = typeof row.createdAt === 'string' && Number.isFinite(Date.parse(row.createdAt)) ? new Date(row.createdAt).toISOString() : null
  return { recordLabel, sourceLabel, conditionsLabel: conditions.join(' · '), createdAt }
}

export function productionVersionLabel(row, campaign, selectedId) {
  if (!campaign?.id || typeof row.sourceKey !== 'string') return ''
  const prefix = `${campaign.id}:`
  if (!row.sourceKey.startsWith(prefix)) return ''
  if (!selectedId) return '현재 선택 기획 없음 · 이전 전달 기록'
  const current = `${prefix}${selectedId}`
  if (row.sourceKey === current || row.sourceKey.startsWith(`${current}:wf2:`)) return '현재 선택한 기획 버전'
  return '이전 기획 버전'
}

// Rows and per-metric totals for the campaign report's own-content tab: published posts only.
export function ownedReportRows(remote = {}, campaignId) {
  const groups = productionBoard(remote, campaignId)
  const published = groups.flatMap(group => group.rows).filter(row => row.recordKind === 'post' && row.status === 'done')
  const postId = row => { const id = Number(String(row.id ?? '').split(':')[0]); return Number.isInteger(id) && id > 0 ? id : null }
  const rows = published.map(row => ({ key:row.key, postId:postId(row), title:row.title || String(row.id), format:row.format, link:publicContentLink(row.url), metrics:productionPostMetrics(row), observedAt:performanceObservedAt(row) }))
  const totals = (rows[0]?.metrics || productionPostMetrics({})).map((metric,index) => {
    const values = rows.map(row => row.metrics[index].value).filter(value => value !== null)
    return { label:metric.label, value:values.length ? values.reduce((sum,value) => sum + value,0) : null, known:values.length }
  })
  const inProgress = groups.filter(group => group.id !== 'published').reduce((sum,group) => sum + group.rows.filter(row => row.recordKind !== 'plan').length,0)
  return { rows, totals, inProgress }
}
