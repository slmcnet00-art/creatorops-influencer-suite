import { unsupportedClaims } from './shortformPlanning.js'

// AI first draft of an own-channel (organic) strategy. The person edits it in the form before saving; nothing is published.
const GOALS = { awareness: '브랜드 인지도·도달', followers: '팔로워·구독자 성장', leads: '문의·구매 전환' }
const PLATFORMS = ['instagram', 'youtube', 'tiktok', 'threads', 'facebook', 'twitter', 'wordpress']
const clip = (value, limit) => (typeof value === 'string' ? value : '').replace(/\s+/g, ' ').trim().slice(0, limit)
const fail = message => Object.assign(Error(message), { status: 422 })

export function normalizeChannelStrategyInput(raw = {}) {
  const input = { platform: PLATFORMS.includes(raw.platform) ? raw.platform : 'instagram', goal: GOALS[raw.goal] ? raw.goal : 'awareness', channelName: clip(raw.channelName, 100), product: clip(raw.product, 300), target: clip(raw.target, 300), differentiator: clip(raw.differentiator, 500) }
  if (!input.product || !input.target) throw fail('제품·서비스와 대상 고객을 입력해주세요.')
  return input
}

export function buildChannelStrategyPrompt(input) {
  return `You plan an ORGANIC own-channel short-form strategy for a Korean brand. No paid ads, no influencer sponsorship, no fake reviews or seeding.
Write everything in Korean. Use ONLY the facts in INPUT about the product; never invent efficacy, numbers, awards, prices or testimonials. Where proof is needed, propose a scene that SHOWS it (comparison, process, close-up) instead of claiming it.
INPUT: ${JSON.stringify({ ...input, goal: GOALS[input.goal] })}
Rules:
- Use the brand's own wording for product attributes. If INPUT says "백탁이 적은", never write "백탁 없는/없이/없음"; never write 안심, 걱정 없이, 순한, 자극 없는 or any feel/effect word INPUT does not contain. This applies to every field, including commentKeyword.
- persona: a role anyone on the brand team can honestly hold (for example the person who makes or tests the product). Never give the speaker a credential, profession or expertise INPUT does not state (no doctor, dermatologist, expert, editor).
- fourWeekPlan.experiment compares TWO VERSIONS OF THE SAME VIDEO IDEA that differ in one production variable only (hook wording, first-second visual, length, caption on/off, thumbnail text, posting time). It is never a comparison against another product or a competitor.
- fourWeekPlan.metric names one number the platform shows (3초 유지율, 평균 시청 시간, 저장 수, 프로필 방문, 팔로우 전환).
- Rhythm for a small team: shortformPerDay is 1 unless INPUT asks for more.
Return ONE JSON object only, with exactly these keys:
{"persona": "who speaks on this channel and from what position (2-3 sentences)",
 "targetAudience": "the viewer, their situation and what makes them stop scrolling (2 sentences)",
 "tone": "speech style in one line",
 "contentPillars": ["3 to 5 lines, each: topic — why this viewer cares — example first-second hook as a question or comparison"],
 "series": ["2 to 4 lines, each: series name — repeatable format — how often"],
 "hookFormulas": ["3 lines, each: formula name — fill-in template using this product's real attributes"],
 "fourWeekPlan": [{"week": 1, "focus": "what to post", "experiment": "the ONE variable compared (A vs B)", "metric": "what number decides"}, 4 items, weeks 1-4],
 "shortformPerDay": integer 0-3, "imagePerWeek": integer 0-7, "articlePerWeek": integer 0-3,
 "commentKeyword": "one short word viewers type in comments, tied to the product",
 "dmTemplate": "reply sent to a viewer who commented that word: greets, gives the promised information, no price or efficacy promise (2-3 sentences)"}
The upload rhythm must be realistic for a small team on ${input.platform}. Each week of fourWeekPlan changes only one variable.`
}

export function parseChannelStrategy(text) {
  let data
  try { data = JSON.parse(String(text).replace(/^```(?:json)?\s*|\s*```$/g, '')) } catch { throw fail('전략 초안 형식이 올바르지 않습니다. 다시 시도해주세요.') }
  const lines = (value, min, max, limit) => { const list = (Array.isArray(value) ? value : []).map(item => clip(item, limit)).filter(Boolean).slice(0, max); if (list.length < min) throw fail('전략 초안에 빠진 항목이 있습니다. 다시 시도해주세요.'); return list }
  const count = (value, max) => Math.min(max, Math.max(0, Number.isInteger(value) ? value : 0))
  const plan = (Array.isArray(data?.fourWeekPlan) ? data.fourWeekPlan : []).slice(0, 4).map((row, index) => ({ week: index + 1, focus: clip(row?.focus, 200), experiment: clip(row?.experiment, 200), metric: clip(row?.metric, 120) }))
  if (plan.length < 4 || plan.some(row => !row.focus || !row.experiment || !row.metric)) throw fail('전략 초안에 4주 계획이 빠졌습니다. 다시 시도해주세요.')
  const result = { persona: clip(data.persona, 600), targetAudience: clip(data.targetAudience, 500), tone: clip(data.tone, 200), contentPillars: lines(data.contentPillars, 3, 5, 300), series: lines(data.series, 2, 4, 250), hookFormulas: lines(data.hookFormulas, 2, 3, 250), fourWeekPlan: plan,
    shortformPerDay: count(data.shortformPerDay, 3), imagePerWeek: count(data.imagePerWeek, 7), articlePerWeek: count(data.articlePerWeek, 3), commentKeyword: clip(data.commentKeyword, 30), dmTemplate: clip(data.dmTemplate, 500) }
  if (!result.persona || !result.targetAudience || !result.tone) throw fail('전략 초안에 빠진 항목이 있습니다. 다시 시도해주세요.')
  return result
}

// The saved record has no separate fields for hook formulas and the four-week plan, so they travel in the series box.
export function channelStrategyForm(draft, input) {
  return { channelName: input.channelName, platform: input.platform, persona: draft.persona, targetAudience: draft.targetAudience, tone: draft.tone, contentPillars: draft.contentPillars.join('\n'),
    series: [...draft.series, ...draft.hookFormulas.map(line => `훅 공식: ${line}`), ...draft.fourWeekPlan.map(row => `${row.week}주차: ${row.focus} / 실험: ${row.experiment} / 판단: ${row.metric}`)].join('\n').slice(0, 2000),
    shortformPerDay: draft.shortformPerDay, imagePerWeek: draft.imagePerWeek, articlePerWeek: draft.articlePerWeek, commentKeyword: draft.commentKeyword, dmTemplate: draft.dmTemplate }
}

// Words the draft uses that the input never backed: absolute or feel/effect claims, and credentials given to the speaker.
export function channelStrategyClaims(draft, input) {
  const text = [draft.persona, draft.targetAudience, draft.tone, ...draft.contentPillars, ...draft.series, ...draft.hookFormulas, ...draft.fourWeekPlan.flatMap(row => [row.focus, row.experiment]), draft.commentKeyword, draft.dmTemplate].join('\n')
  const supplied = JSON.stringify(input).replace(/\s+/g, '')
  const credentials = (text.match(/피부과|전문의|의사|약사|전문\s*지식|전문가|에디터|수상|인증\s*받/g) || []).filter(word => !supplied.includes(word.replace(/\s+/g, '')))
  return [...new Set([...unsupportedClaims({ caption: text }, { brand: input }), ...credentials])].slice(0, 10)
}
