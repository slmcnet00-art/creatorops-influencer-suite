// Reading values out of uploaded report spreadsheets: header matching, number parsing and
// de-duplication. Kept free of React so each rule is testable.

export function normalizeRawKey(value) {
  return String(value ?? '').toLowerCase().replace(/[^\u3131-\u318e\uac00-\ud7a3a-z0-9]+/gi, '')
}

const HANGUL = /[\u3131-\u318e\uac00-\ud7a3]/
// Words are compared without a plural "s", so "View" names "views" and "Likes" names "like".
const headerWords = (key) => String(key ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((word) => (word.length > 3 ? word.replace(/s$/, '') : word))

// Whether a header that is not an exact match still names the alias. Latin aliases must be at
// least 3 letters and appear as whole words ("er" must not match "Followers"); Korean headers are
// written without spaces, so a Korean alias of 2+ characters may appear inside the header.
function headerNamesAlias(key, alias) {
  const normalizedAlias = normalizeRawKey(alias)
  if (HANGUL.test(normalizedAlias)) return normalizedAlias.length >= 2 && normalizeRawKey(key).includes(normalizedAlias)
  if (normalizedAlias.length < 3) return false
  const aliasWords = headerWords(alias)
  const words = headerWords(key)
  if (!aliasWords.length) return false
  return words.some((_, start) => aliasWords.every((word, offset) => words[start + offset] === word))
}

export function getPayloadValue(payload = {}, aliases = []) {
  const entries = Object.entries(payload)
  // Aliases are listed most-specific first; that order decides, not the column order in the sheet.
  for (const alias of aliases.map(normalizeRawKey).filter(Boolean)) {
    const exact = entries.find(([key]) => normalizeRawKey(key) === alias)
    if (exact) return exact[1]
  }
  // Aliases are listed most-specific first, so the first alias that any header names wins.
  for (const alias of aliases) {
    const match = entries.find(([key]) => headerNamesAlias(key, alias))
    if (match) return match[1]
  }
  return undefined
}

const UNIT_MULTIPLIERS = { 억: 1e8, 만: 1e4, 천: 1e3, billion: 1e9, million: 1e6, thousand: 1e3, b: 1e9, m: 1e6, k: 1e3 }

// A unit counts only when attached to the number ("1.2M", "12만", "5 million"), never because the
// letter appears later in the text ("5 comments", "300 KRW").
export function parseMetricNumber(value) {
  if (value === null || value === undefined || value === '') return 0
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const match = String(value).toLowerCase().match(/(-?\d[\d,]*(?:\.\d+)?)\s*(억|만|천|billion|million|thousand|b|m|k)?(?![a-z])/)
  if (!match) return 0
  const number = Number(match[1].replace(/,/g, ''))
  return Number.isFinite(number) ? number * (UNIT_MULTIPLIERS[match[2]] || 1) : 0
}

const rateNumber = (value) => {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const parsed = Number(String(value).replace(/,/g, '').replace(/[^0-9.-]/g, ''))
  return String(value).trim() && Number.isFinite(parsed) ? parsed : null
}

// A rate column holds fractions (0.045 = 4.5%) only when every value in it is at most 1 and none
// is written with a percent sign. Judged per column, so a genuine 0.8% is not turned into 80%.
export function rateColumnIsFraction(values = []) {
  const present = values.filter((value) => rateNumber(value) !== null)
  if (!present.length) return false
  if (present.some((value) => typeof value === 'string' && value.includes('%'))) return false
  return present.every((value) => Math.abs(rateNumber(value)) <= 1)
}

// `isFraction` comes from rateColumnIsFraction. When the column is unknown (rows stored before
// that was recorded) only numeric cells at most 1 are treated as fractions, as before.
export function parseRatePercent(value, isFraction) {
  const number = rateNumber(value)
  if (number === null) return 0
  if (typeof value === 'string' && value.includes('%')) return number
  if (isFraction === undefined) return typeof value === 'number' && Math.abs(number) <= 1 ? number * 100 : number
  return isFraction ? number * 100 : number
}

// The same content uploaded again replaces the earlier row: latest import wins, one row per
// content. Identity is URL + title when there is a URL, otherwise creator + title. The title is
// part of it because the only link in a sheet may be the creator's channel, shared by all their
// videos; a row that has neither a URL nor a title is never merged with another.
export function dedupeExternalReportRows(rows = [], { urlOf, creatorOf, titleOf }) {
  const latest = new Map()
  const passthrough = []
  rows.forEach((row, index) => {
    const payload = row?.payload ?? {}
    const url = String(urlOf(payload) ?? '').trim().toLowerCase().replace(/\/+$/, '')
    const [creator, title] = [creatorOf(payload), titleOf(payload)].map((part) => String(part ?? '').trim().toLowerCase())
    const identity = url ? `${url}|${title}` : title ? `${creator}|${title}` : ''
    if (!identity) { passthrough.push({ row, index }); return }
    const key = [row?.rawSourceId, row?.normalizedType, row?.brandId, row?.campaignId, identity].map((part) => String(part ?? '')).join('||')
    const previous = latest.get(key)
    const time = Date.parse(row?.importedAt || '') || 0
    if (!previous || time >= previous.time) latest.set(key, { row, index: previous ? previous.index : index, time })
  })
  return [...latest.values(), ...passthrough].sort((left, right) => left.index - right.index).map((entry) => entry.row)
}

// Every uploaded row records the brand and campaign that were open when it was uploaded, so one
// campaign's file can never be counted in another campaign's report.
export function stampReportScope(rows = [], { brandId, campaignId } = {}) {
  return rows.map((row) => ({ ...row, brandId: row.brandId ?? brandId ?? null, campaignId: row.campaignId ?? campaignId ?? null }))
}

const sameId = (left, right) => left != null && right != null && String(left) === String(right)

// Rows with no recorded owner belong to no report.
export const reportRowsForCampaign = (rows = [], campaignId) => rows.filter((row) => sameId(row?.campaignId, campaignId))
export const reportRowsForBrand = (rows = [], brandId) => rows.filter((row) => sameId(row?.brandId, brandId))

// Where an uploaded report file goes is chosen explicitly at upload time. Without a valid target
// the upload is refused, so a file can never land in "whatever campaign happened to be open".
export function resolveReportUploadTarget(campaigns = [], campaignId) {
  const campaign = campaigns.find((item) => sameId(item?.id, campaignId))
  if (!campaign) return { ok: false, message: '리포트를 반영할 캠페인을 먼저 선택해주세요.' }
  if (campaign.brandId == null) return { ok: false, message: '선택한 캠페인에 브랜드가 지정되어 있지 않습니다.' }
  return { ok: true, campaign, scope: { brandId: campaign.brandId, campaignId: campaign.id } }
}

// A bulk tracking row goes to the campaign it names, or to the open campaign when it names none.
// A name that matches no campaign of this brand is not guessed.
export function resolveTrackingRowCampaign(campaigns = [], { brandId, campaignName = '', selectedCampaignId } = {}) {
  const brandCampaigns = campaigns.filter((campaign) => sameId(campaign?.brandId, brandId))
  const name = String(campaignName).trim()
  if (name) return brandCampaigns.find((campaign) => String(campaign.name || '').trim() === name) || null
  return brandCampaigns.find((campaign) => sameId(campaign.id, selectedCampaignId)) || null
}
