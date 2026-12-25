// Where a campaign stands and what needs doing next, from records the workspace already holds.
// Nothing here is estimated: every count is a count of saved records.

const SENT = new Set(['발송 완료', '응답', '섭외 완료'])
const sameId = (a, b) => String(a) === String(b)
const isSent = (item = {}) => Boolean(item.sentAt) || SENT.has(item.status)
const hasEmail = (creator = {}) => /\S+@\S+\.\S+/.test(String(creator.contactEmail || ''))

export function campaignProgress({ campaign, planChosen = false, collaborators = [], outreach = [], recruited = [], trackedPosts = [], guideCount = 0, staleGuideCount = 0, owned = null } = {}) {
  if (!campaign) return { steps: [], todos: [], blocked: null }
  const mode = campaign.executionMode || 'influencer'
  const withInfluencers = mode !== 'owned', withOwned = mode !== 'influencer'
  const recruitedIds = new Set(recruited.map((item) => String(item.creatorId)))
  const sentTo = new Set(outreach.filter(isSent).map((item) => String(item.creatorId)))
  const contacted = collaborators.filter((creator) => sentTo.has(String(creator.id)) || recruitedIds.has(String(creator.id)))
  const missingEmail = collaborators.filter((creator) => !hasEmail(creator) && !sentTo.has(String(creator.id)) && !recruitedIds.has(String(creator.id)))
  const drafts = outreach.filter((item) => !isSent(item) && collaborators.some((creator) => sameId(creator.id, item.creatorId) && hasEmail(creator)))
  const confirmed = collaborators.filter((creator) => recruitedIds.has(String(creator.id)))
  const uploadedBy = new Set(trackedPosts.map((post) => String(post.creatorId)))
  const awaitingUpload = confirmed.filter((creator) => !uploadedBy.has(String(creator.id)))
  const measured = trackedPosts.filter((post) => Number.isFinite(Number(post.views)) && post.views !== null && post.views !== '')
  const ownedCount = (id) => (withOwned ? owned?.[id] ?? 0 : 0)
  const ownedKnown = withOwned && owned !== null

  const steps = [{ id: 'plan', title: '기획', state: planChosen ? 'done' : 'now', detail: planChosen ? '촬영 기획 확정' : '촬영 기획 없음' }]
  if (withInfluencers) {
    const state = !collaborators.length ? 'todo' : missingEmail.length ? 'blocked' : confirmed.length === collaborators.length ? 'done' : 'now'
    steps.push({ id: 'recruit', title: '섭외', state, detail: !collaborators.length ? '배정된 크리에이터 없음' : missingEmail.length ? `이메일 없음 ${missingEmail.length}명` : `발송 ${contacted.length} · 확정 ${confirmed.length} / ${collaborators.length}명` })
  }
  const makeParts = [withInfluencers && collaborators.length ? `가이드 ${guideCount}/${collaborators.length}` : '', ownedKnown ? `자체 초안 ${ownedCount('preparing') + ownedCount('review')}` : ''].filter(Boolean)
  const makeDone = (!withInfluencers || (collaborators.length > 0 && guideCount >= collaborators.length)) && (!ownedKnown || ownedCount('preparing') + ownedCount('review') === 0)
  steps.push({ id: 'make', title: withInfluencers && withOwned ? '제작·가이드' : withOwned ? '제작' : '가이드', state: ownedCount('attention') ? 'blocked' : !planChosen ? 'todo' : makeDone && makeParts.length ? 'done' : 'now', detail: ownedCount('attention') ? `확인 필요 ${ownedCount('attention')}건` : makeParts.join(' · ') || '시작 전' })
  const publishParts = [withInfluencers ? `업로드 ${trackedPosts.length}` : '', ownedKnown ? `예약 ${ownedCount('scheduled')} · 발행 ${ownedCount('published')}` : ''].filter(Boolean)
  const published = trackedPosts.length + ownedCount('published')
  steps.push({ id: 'publish', title: withInfluencers && withOwned ? '업로드·발행' : withOwned ? '발행' : '업로드', state: published ? 'now' : 'todo', detail: publishParts.join(' · ') })
  steps.push({ id: 'result', title: '성과', state: measured.length ? 'now' : 'todo', detail: measured.length ? `관측 ${measured.length}건` : '관측 전' })

  const todos = []
  if (!planChosen) todos.push({ id: 'plan', tone: 'info', title: '촬영 기획 만들기', where: '기획·전략', target: 'plan' })
  if (withInfluencers && !collaborators.length) todos.push({ id: 'assign', tone: 'info', title: '크리에이터 발굴·배정', where: '인플루언서 협업 · 발굴', target: 'discovery' })
  if (missingEmail.length) todos.push({ id: 'email', tone: 'danger', title: `이메일 없는 후보 ${missingEmail.length}명`, where: '인플루언서 협업 · 후보·섭외', target: 'collaboration' })
  if (drafts.length) todos.push({ id: 'drafts', tone: 'info', title: `발송 전 섭외 메일 ${drafts.length}건`, where: '인플루언서 협업 · 메시지', target: 'messages' })
  if (staleGuideCount) todos.push({ id: 'guides', tone: 'warn', title: `기획 변경으로 재검토할 가이드 ${staleGuideCount}건`, where: '인플루언서 협업 · 가이드', target: 'guides' })
  if (awaitingUpload.length) todos.push({ id: 'uploads', tone: 'info', title: `업로드 미등록 ${awaitingUpload.length}명`, where: '인플루언서 협업 · 업로드 추적', target: 'tracking' })
  if (ownedCount('review')) todos.push({ id: 'review', tone: 'info', title: `자체 제작 검수 대기 ${ownedCount('review')}건`, where: '자체 제작', target: 'owned' })
  if (ownedCount('attention')) todos.push({ id: 'attention', tone: 'danger', title: `자체 제작 확인 필요 ${ownedCount('attention')}건`, where: '자체 제작', target: 'owned' })

  const blocked = missingEmail.length
    ? { message: `후보 ${missingEmail.length}명의 이메일이 없어 섭외 메일을 보낼 수 없습니다.`, action: '연락처 입력', target: 'collaboration' }
    : ownedCount('attention') ? { message: `자체 제작 ${ownedCount('attention')}건이 실패했거나 확인이 필요합니다.`, action: '제작 보드 열기', target: 'owned' } : null
  return { steps, todos, blocked, counts: { candidates: collaborators.length, contacted: contacted.length, confirmed: confirmed.length, uploaded: trackedPosts.length } }
}

// The outreach state of one creator in one campaign, as a label and a tone.
export function creatorOutreachState(creator, { outreach = [], recruited = [] } = {}) {
  if (recruited.some((item) => sameId(item.creatorId, creator.id))) return { label: '확정', tone: 'ok' }
  const mine = outreach.filter((item) => sameId(item.creatorId, creator.id))
  if (mine.some((item) => item.status === '응답')) return { label: '회신 받음', tone: 'info' }
  if (mine.some(isSent)) return { label: '회신 대기', tone: 'info' }
  if (!hasEmail(creator)) return { label: '연락처 없음', tone: 'danger' }
  if (mine.length) return { label: '발송 전', tone: 'info' }
  return { label: '후보', tone: 'type' }
}

export const validContactEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim())
