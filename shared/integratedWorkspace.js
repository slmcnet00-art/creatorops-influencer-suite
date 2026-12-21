// A separate frontend entry, using the existing workspace and permissions.
export function isIntegratedWorkspace(pathname = '') {
  return /^\/workspace\/?$/.test(pathname)
}

export function contentflowLink(path) {
  const origin = 'https://contentbot-ep3b.onrender.com'
  try {
    const url = new URL(path, origin)
    return url.origin === origin && !url.username && !url.password ? url.href : null
  } catch { return null }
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
}

export function productionBoard(remote = {}, campaignId) {
  const allPlans = Array.isArray(remote.plans) ? remote.plans : []
  const allDrafts = Array.isArray(remote.derivatives) ? remote.derivatives : []
  const plans = campaignId == null ? allPlans : allPlans.filter(p => String(p.sourceKey || '').startsWith(String(campaignId) + ':'))
  const sourceKeys = new Set(plans.map(p => p.sourceKey).filter(Boolean))
  const drafts = campaignId == null ? allDrafts : allDrafts.filter(d => sourceKeys.has(d.sourceKey))
  const itemIds = new Set([...plans, ...drafts].map(r => String(r.itemId)))
  const posts = (Array.isArray(remote.posts) ? remote.posts : []).filter(p => campaignId == null || (p.itemId != null && itemIds.has(String(p.itemId))))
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
    groups.find(g => g.id === stage).rows.push({ ...row, key, statusLabel: label, detailUrl: contentflowLink(row.recordKind === 'post' ? '/posts/' : row.url || '/unified/') })
  }
  return groups
}
