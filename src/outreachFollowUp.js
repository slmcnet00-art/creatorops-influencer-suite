// Follow-up (reminder) mail: one first proposal per creator per campaign, then a limited number of
// reminders to creators who have not answered.
export const MAX_FOLLOW_UPS = 2
const SENT = '발송 완료'
const ANSWERED = new Set(['응답', '섭외 완료'])
const BLOCKED = new Set(['캠페인 제외', '전체 수신 거부', '수신 거부'])

export const followUpNumber = (item = {}) => Math.max(0, Math.floor(Number(item.followUpNumber) || 0))
const samePair = (left, right) => left.creatorId === right.creatorId && left.campaignId === right.campaignId
const wasSent = (item) => Boolean(item.sentAt) || item.status === SENT

// A duplicate is another sent message of the same step: the first proposal, or the same reminder.
export function hasDuplicateSentOutreach(item, outreach = []) {
  if (!item?.creatorId || !item?.campaignId) return false
  const step = followUpNumber(item)
  return outreach.some((candidate) => candidate.id !== item.id && samePair(candidate, item) && followUpNumber(candidate) === step && wasSent(candidate))
}

// The server refuses a second send with the same key, so each step has its own.
export function outreachIdempotencyKey(item) {
  const step = followUpNumber(item)
  return `${item.campaignId}:${item.creatorId}:email${step ? `:followup-${step}` : ''}`
}

export function followUpEligibility(item, outreach = []) {
  if (!item) return { allowed: false, reason: '메시지를 찾지 못했습니다.' }
  const thread = outreach.filter((candidate) => samePair(candidate, item))
  if (thread.some((candidate) => BLOCKED.has(candidate.status))) return { allowed: false, reason: '발송 제외 또는 수신 거부 상태라 후속 메일을 보낼 수 없습니다.' }
  if (thread.some((candidate) => ANSWERED.has(candidate.status))) return { allowed: false, reason: '이미 응답한 크리에이터입니다. 후속 메일 대신 답장으로 이어가세요.' }
  if (!wasSent(item)) return { allowed: false, reason: '먼저 보낸 메일이 있어야 후속 메일을 만들 수 있습니다.' }
  if (thread.some((candidate) => followUpNumber(candidate) > 0 && !wasSent(candidate))) return { allowed: false, reason: '아직 보내지 않은 후속 메일이 이미 있습니다.' }
  const sentFollowUps = thread.filter((candidate) => followUpNumber(candidate) > 0).length
  if (sentFollowUps >= MAX_FOLLOW_UPS) return { allowed: false, reason: `후속 메일은 캠페인당 ${MAX_FOLLOW_UPS}회까지 보낼 수 있습니다.` }
  return { allowed: true, reason: '', number: sentFollowUps + 1 }
}

const REMINDERS = {
  ko: (name) => `안녕하세요${name ? ` ${name}님` : ''},\n\n앞서 보내드린 협업 제안 메일을 확인하셨는지 여쭙고자 다시 연락드립니다.\n검토에 필요한 정보가 더 있으시면 편하게 회신 부탁드립니다. 관심이 없으시다면 회신 주지 않으셔도 됩니다.\n\n감사합니다.`,
  en: (name) => `Hi${name ? ` ${name}` : ''},\n\nI'm following up on the collaboration proposal I sent earlier. If you need any more details to consider it, just reply to this email. If it isn't of interest, no reply is needed.\n\nThank you.`,
}

export function buildFollowUpItem(original, { id, number, creatorName = '', language = 'ko', createdAt = '' }) {
  const reminder = (/^ko|한국/i.test(language) ? REMINDERS.ko : REMINDERS.en)(creatorName)
  const subject = String(original.subject || '').trim()
  return {
    ...original,
    id,
    status: '승인 대기',
    sentAt: '',
    followUpNumber: number,
    followUpOf: original.followUpOf || original.id,
    source: '후속 메일',
    subject: /^re:/i.test(subject) ? subject : `Re: ${subject}`,
    message: reminder,
    manualEdited: false,
    messageUpdatedAt: createdAt,
    deliveryError: '',
    providerMessageId: '',
  }
}
