// One money parser for every amount the app reads from a form, an upload or stored data.
// Returns a number of won, or null when the value carries no usable amount.
const UNITS = { 천: 1e3, 만: 1e4, 억: 1e8 }

export function parseMoney(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const text = String(value ?? '').replace(/[\s,₩￦원]/g, '')
  if (!text) return null
  const match = text.match(/^(-?\d+(?:\.\d+)?)(천|만|억)?$/)
  if (!match) return null
  return Math.round(Number(match[1]) * (UNITS[match[2]] || 1))
}

// For sums: an unknown amount contributes nothing instead of poisoning the total with NaN.
export const moneyOrZero = (value) => Math.max(0, parseMoney(value) ?? 0)
