// Rules for regenerating an outreach message from a template.
const SENT_STATUSES = new Set(['발송 완료', '응답', '섭외 완료'])
export const OPERATOR_CONFIRMED_SOURCE = '운영자 수동 확정 금액'

// A sent message is a record of what the creator received and is never rewritten.
export function outreachIsSent(item = {}) {
  return Boolean(item.sentAt) || SENT_STATUSES.has(item.status)
}

// An amount the operator confirmed survives a template change that still uses a fixed offer.
export function keepConfirmedTerms(existing, rebuilt) {
  if (existing?.guideSource !== OPERATOR_CONFIRMED_SOURCE || !existing.fixedOfferAmountKrw) return rebuilt
  if (rebuilt?.pricingMode !== 'fixed_guide') return rebuilt
  return { ...rebuilt, fixedOfferAmountKrw: existing.fixedOfferAmountKrw, guideSource: existing.guideSource }
}

// Splits a selection into what will be regenerated, what is skipped as already sent, and which
// of the regenerated ones carry hand-edited text the operator must agree to lose.
export function planOutreachRebuild(items = [], selectedIds = []) {
  const selected = new Set(selectedIds)
  const targets = items.filter((item) => selected.has(item.id))
  const rebuild = targets.filter((item) => !outreachIsSent(item))
  return {
    rebuildIds: rebuild.map((item) => item.id),
    skippedSent: targets.length - rebuild.length,
    manualEdited: rebuild.filter((item) => item.manualEdited).length,
  }
}
