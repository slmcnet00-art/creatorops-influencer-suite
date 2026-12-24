// Local cross-service check: the real CreatorOps bridge routes against a ContentFlow running on this machine.
// It writes to that ContentFlow's database (a plan, a rule edit, a schedule edit), so point it at a throwaway one.
// Usage: GO_LIVE.md section 6.
import express from 'express'
import { readFileSync } from 'node:fs'
import { createUnifiedContent, CONTENTFLOW_ORIGIN } from '../server/unifiedContent.js'
import { normalizePlanningInput, parseShortformPlan } from '../shared/shortformPlanning.js'
const LOCAL = process.env.CONTENTFLOW_LOCAL || 'http://127.0.0.1:8791', code = process.env.CONTENTFLOW_CODE || ''
if (!/^cfu_/.test(code)) { console.error('CONTENTFLOW_CODE 에 로컬 ContentFlow 에서 발급한 연결 코드를 넣어주세요. 사용법은 GO_LIVE.md 6번을 보세요.'); process.exit(2) }
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(LOCAL)) { console.error('이 점검은 로컬 ContentFlow 에만 씁니다. 운영 서버 주소는 받지 않습니다.'); process.exit(2) }
// The saved-plan fixture of the planning tests, so the handoff carries a plan the validator accepts.
const lines = readFileSync(new URL('../tests/shortform-planning.test.mjs', import.meta.url), 'utf8').split('\n')
const [refSrc, rawSrc, fixtureSrc] = ['const ref = ', 'const raw = ', 'const fixture = '].map(prefix => lines.find(line => line.startsWith(prefix)))
const { raw, fixture } = new Function(`${refSrc}\n${rawSrc}\n${fixtureSrc}\nreturn { raw, fixture }`)()
const input = normalizePlanningInput(raw()), record = { id: 'v1', input, plan: parseShortformPlan(JSON.stringify(fixture(input)), input) }
const campaign = { id: 'camp1', name: '점검 캠페인', shortformPlans: [record], shortformSelectedPlanId: 'v1', preferredPlatforms: ['Instagram'] }
const rows = []
const table = () => { const q = { filters: [], select() { return q }, eq(k, v) { q.filters.push([k, v]); return q }, order() { return q }, async limit() { return { data: rows.filter(r => q.filters.every(([k, v]) => k === 'metadata->>brandId' ? r.metadata.brandId === v : r[k] === v)).slice(-1), error: null } }, async insert(row) { rows.push({ id: rows.length + 1, ...row }); return { error: null } } }; return q }
const app = express(); app.use(express.json())
let role = 'Manager'
const provisionKey = process.env.CONTENTFLOW_PROVISION_KEY || ''
createUnifiedContent({ app, env: { LLM_OPS_ENCRYPTION_KEY: Buffer.alloc(32, 5).toString('base64'), CONTENTFLOW_PROVISION_KEY: provisionKey }, workspaceId: 'ws', authenticate: (req, _res, next) => { req.workspaceUser = { id: 'member-1', role }; next() }, getClient: () => ({ from: table }),
  authorizeBrand: async () => ({ brand: { id: 7, name: '점검 브랜드', brief: {} }, campaigns: [campaign] }),
  fetchImpl: (url, options) => fetch(String(url).replace(CONTENTFLOW_ORIGIN, LOCAL), options) })
app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }))
const server = app.listen(0); await new Promise(r => server.once('listening', r)); const base = 'http://127.0.0.1:' + server.address().port
const call = async (path, body) => { const r = await fetch(base + '/unified/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined); return [r.status, await r.json().catch(() => ({}))] }
const out = [], step = (name, ok, note = '') => { out.push(ok); console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (note ? ' — ' + String(note).slice(0, 230) : '')) }
try {
  let [s, b] = await call('connections', { brandId: 7, code }); step('연결', s === 200 && b.data.connected, JSON.stringify(b))
  ;[s, b] = await call('workspace?brandId=7'); const ws = b.data
  step('연결 상태·권한', s === 200 && ws.connected && ws.generateEnabled === true, JSON.stringify({ connected: ws?.connected, capabilities: ws?.capabilities, keys: ws && Object.keys(ws) }))
  ;[s, b] = await call('plans/dispatch', { brandId: 7, campaignId: 'camp1', planId: 'v1' }); step('기획 전달', s === 200 || s === 201, JSON.stringify(b))
  ;[s, b] = await call('workspace?brandId=7&campaignId=camp1'); const plan = b.data?.plans?.[0]
  step('기획 목록에 레퍼런스 포함', s === 200 && plan?.references?.length === 2 && plan.execution?.platforms?.[0] === 'instagram', JSON.stringify(plan))
  for (const channel of ['comment', 'dm']) { [s, b] = await call(`inbox?brandId=7&channel=${channel}&status=all`); step(`${channel} 목록`, s === 200 && b.data.threads?.length === 1 && b.data.replyEnabled === true, JSON.stringify({ n: b.data?.threads?.length, replyEnabled: b.data?.replyEnabled, m: b.message })) }
  ;[s, b] = await call('inbox?brandId=7&channel=dm&status=all'); const thread = b.data.threads[0]
  ;[s, b] = await call(`inbox?brandId=7&channel=dm&status=all&threadId=${thread.id}`); step('DM 대화 열기', s === 200 && b.data.selected?.messages?.length === 1 && b.data.selected.thread.id === thread.id, JSON.stringify(b.data?.selected?.messages?.[0] || b))
  ;[s, b] = await call('inbox/status', { brandId: 7, threadId: thread.id, status: 'resolved' }); step('완료 처리', s === 200, JSON.stringify(b))
  ;[s, b] = await call('inbox/reply', { brandId: 7, threadId: thread.id, message: '점검 답장' }); step('DM 답장은 가짜 토큰이라 실패로 정직하게 보고', s !== 422 && (s >= 400 || b.data?.sent === false), s + ' ' + JSON.stringify(b))
  ;[s, b] = await call('flows?brandId=7'); const flow = b.data?.flows?.[0]; step('자동 응답 목록', s === 200 && flow?.simple === true, JSON.stringify(flow || b))
  ;[s, b] = await call('flows/save', { brandId: 7, flowId: flow.id, name: '링크 안내 수정', keyword: '링크', replyText: 'DM 확인해주세요', dmText: '링크입니다 (수정)' }); step('규칙 수정', s === 200, JSON.stringify(b))
  ;[s, b] = await call('flows/toggle', { brandId: 7, flowId: flow.id, active: true }); step('자동 발송 꺼진 서버에서는 켜기 거절', s === 409 || s === 422, s + ' ' + b.message)
  ;[s, b] = await call('posts?brandId=7'); const post = b.data?.posts?.[0]; step('예약 목록', s === 200 && post?.status === 'pending', JSON.stringify(post || b))
  ;[s, b] = await call('guardian/check', { brandId: 7, title: '점검', caption: '일상 기록', hashtags: '#daily' }); step('검수', s === 200 && b.data?.guardian?.level === 'green', JSON.stringify(b).slice(0, 200))
  const when = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 16)
  ;[s, b] = await call('posts/update', { brandId: 7, postId: post.id, title: post.title, caption: '수정한 캡션', hashtags: '#daily', scheduledAt: when }); step('예약 수정', s === 200, JSON.stringify(b).slice(0, 200))
  ;[s, b] = await call('posts/options?brandId=7'); step('새 예약 선택지', s === 200 && b.data.accounts?.length === 1 && b.data.platforms?.[0] === 'instagram' && b.data.createEnabled === true, JSON.stringify(b.data || b))
  ;[s, b] = await call('posts/drive-files?brandId=7'); step('Drive 미연결 브랜드는 파일 대신 안내', s === 200 && b.data.files.length === 0 && /Drive/.test(b.data.error), JSON.stringify(b.data || b))
  ;[s, b] = await call('posts/create', { brandId: 7, accountId: b && post.id ? (await call('posts/options?brandId=7'))[1].data.accounts[0].id : 0, mediaType: 'text', platforms: ['instagram'], title: '', caption: '점검용 텍스트 예약', hashtags: '', scheduledAt: when }); const made = b.data?.post
  step('새 예약 만들기', s === 200 && made?.status === 'pending' && made.scheduledAt === when, JSON.stringify(b).slice(0, 200))
  ;[s, b] = await call('posts/create', { brandId: 7, accountId: 1, mediaType: 'short', platforms: ['youtube'], title: '', caption: 'x', hashtags: '', driveFileId: 'f', scheduledAt: when }); step('연결 안 된 플랫폼으로는 예약 거절', s === 422, s + ' ' + b.message)
  ;[s, b] = await call('posts/publish-now', { brandId: 7, postId: made.id }); step('즉시 발행은 따로 허용한 연결만', s === 403 && /즉시 발행/.test(b.message), s + ' ' + b.message)
  ;[s, b] = await call('posts/delete', { brandId: 7, postId: made.id }); step('예약 취소', s === 200 && b.data.deleted === true, JSON.stringify(b))
  ;[s, b] = await call('posts?brandId=7'); step('취소한 예약은 목록에서 사라짐', s === 200 && !b.data.posts.some(p => p.id === made.id), b.data?.posts?.length)
  ;[s, b] = await call('strategies', { brandId: 7, channelName: '점검 채널', platform: 'instagram', persona: '점검 화자', contentPillars: '주제1\n주제2', shortformPerDay: 1 }); step('채널 전략 저장', s === 200 && b.data.strategy?.channelName === '점검 채널' && b.data.strategy.contentPillars.length === 2, JSON.stringify(b).slice(0, 200))
  ;[s, b] = await call('strategies?brandId=7'); step('채널 전략 목록', s === 200 && b.data.strategies.some(row => row.channelName === '점검 채널' && row.shortformPerDay === 1), JSON.stringify(b).slice(0, 160))
  ;[s, b] = await call('references', { brandId: 7, platform: 'instagram', contentType: 'shortform', url: 'https://example.invalid/reel/1', title: '점검 레퍼런스', caption: '점검 캡션' }); const savedRef = b.data?.reference
  step('레퍼런스 저장', s === 200 && savedRef?.status === 'saved' && savedRef.viewCount === null, JSON.stringify(b).slice(0, 200))
  if (savedRef?.id) { const remix = { brandId: 7, referenceId: savedRef.id, template: 'commentary', rightsBasis: 'owned_upload', platform: 'instagram' }
    ;[s, b] = await call('references/remix', { ...remix, rightsCertified: false }); step('리믹스: 사용 근거 확인이 없으면 만들지 않음', s === 409, JSON.stringify(b))
    ;[s, b] = await call('references/remix', { ...remix, rightsCertified: true }); step('리믹스: 근거를 확인하면 제작안 생성', s === 200 && b.data.remix.storyboard.length > 2 && b.data.remix.renderReady === false && b.data.remixes.length === 1, JSON.stringify(b).slice(0, 200)) }
  ;[s, b] = await call('references?brandId=7&contentType=shortform'); step('레퍼런스 목록', s === 200 && b.data.references.some(row => row.id === savedRef.id), JSON.stringify(b).slice(0, 120))
  ;[s, b] = await call('references/analyze', { brandId: 7, referenceId: savedRef.id }); step('레퍼런스 가이드: AI 키 없으면 사유 안내', s === 502 && /AI/.test(b.message), s + ' ' + b.message)
  ;[s, b] = await call('references/archive', { brandId: 7, referenceId: savedRef.id }); step('레퍼런스 보관', s === 200 && b.data.archived === true, JSON.stringify(b))
  ;[s, b] = await call('references/item?brandId=7&referenceId=' + savedRef.id); step('보관한 레퍼런스는 열리지 않음', s === 404, s)
  ;[s, b] = await call('autoscan?brandId=7'); const scanAccount = b.data?.accounts?.[0]
  step('자동 스캔 설정 목록', s === 200 && scanAccount && scanAccount.config === null && b.data.editEnabled === true && b.data.publishNowEnabled === false, JSON.stringify(b).slice(0, 160))
  ;[s, b] = await call('autoscan/folders?brandId=7'); step('자동 스캔: Drive 미연결 브랜드는 폴더 대신 안내', s === 200 && b.data.folders.length === 0 && /Drive/.test(b.data.error), JSON.stringify(b.data || b))
  const scan = { brandId: 7, accountId: scanAccount.id, folderId: '', platforms: ['instagram'], mediaType: 'reel', tone: '친근한', mode: 'queue', keywords: '', intervalDays: 1, dailyLimit: 1, skipWeekends: false }
  ;[s, b] = await call('autoscan/save', { ...scan, mode: 'immediate' }); step('자동 스캔: 감지 즉시 발행은 따로 허용한 연결만', s === 403 && /즉시 발행/.test(b.message), s + ' ' + b.message)
  ;[s, b] = await call('autoscan/save', scan); step('자동 스캔 설정 저장', s === 200 && b.data.config?.active === true && b.data.config.mode === 'queue', JSON.stringify(b).slice(0, 160))
  ;[s, b] = await call('autoscan/save', { brandId: 7, accountId: scanAccount.id, active: false }); step('자동 스캔 끄기', s === 200 && b.data.config?.active === false, JSON.stringify(b).slice(0, 120))
  ;[s, b] = await call('accounts/pause', { brandId: 7, accountId: scanAccount.id }); step('채널 계정 일시 중지', s === 200 && b.data.active === false, JSON.stringify(b))
  ;[s, b] = await call('accounts/resume', { brandId: 7, accountId: scanAccount.id }); step('채널 계정 다시 켜기', s === 200 && b.data.active === true, JSON.stringify(b))
  ;[s, b] = await call('batches', { brandId: 7, title: '점검 배치', rows: [{ type: 'shortform', subject: '점검 소재', goal: '저장 유도' }, { type: 'article', subject: '점검 글' }] }); const madeBatch = b.data?.batch
  step('대량 제작 배치 저장', s === 200 && madeBatch?.total === 2 && b.data.rows.length === 2 && b.data.rows.every(row => !row.content && row.guardianLevel === 'pending'), JSON.stringify(b).slice(0, 200))
  ;[s, b] = await call('batches/generate', { brandId: 7, batchId: madeBatch.id }); step('대량 제작 초안 생성', s === 200 && b.data.rows.every(row => row.content && row.guardianLevel !== 'pending'), JSON.stringify(b).slice(0, 200))
  ;[s, b] = await call('batches/item?brandId=7&batchId=' + madeBatch.id); step('대량 제작 배치 다시 열기', s === 200 && b.data.rows[0].content.length > 0, s)
  ;[s, b] = await call('batches?brandId=7'); step('대량 제작 목록', s === 200 && b.data.batches.some(row => row.id === madeBatch.id), s)
  ;[s, b] = await call('batches/item?brandId=7&batchId=' + madeBatch.id); const fileItem = b.data.rows[0].id
  ;[s, b] = await call('batches/review', { brandId: 7, batchId: madeBatch.id, itemIds: [fileItem], action: 'approve' }); step('대량 제작 항목 승인', s === 200 && (b.data.blocked.length === 1 || b.data.rows[0].status === 'draft_approved'), JSON.stringify(b).slice(0, 160))
  ;[s, b] = await call('batches/review', { brandId: 7, batchId: madeBatch.id, itemIds: [fileItem], action: 'hold' }); step('대량 제작 항목 보류', s === 200 && b.data.rows[0].status === 'draft_hold', JSON.stringify(b).slice(0, 120))
  ;[s, b] = await call('batches/schedule', { brandId: 7, batchId: madeBatch.id, startAt: '2020-01-01T09:00', platformsByType: { article: ['wordpress'] } }); step('대량 제작 예약: 지난 시간은 거절', s === 422, JSON.stringify(b))
  ;[s, b] = await call('batches/schedule', { brandId: 7, batchId: madeBatch.id, startAt: '2099-01-01T09:00', platformsByType: { article: ['wordpress'], shortform: ['instagram'], image: ['instagram'] } }); step('대량 제작 예약: 승인한 항목이 없으면 아무것도 예약하지 않음', s === 200 && b.data.scheduled.length === 0 && b.data.skipped.length > 0 && b.data.batch.status !== 'batch_scheduled', JSON.stringify(b).slice(0, 300))
  ;[s, b] = await call(`batches/localizations?brandId=7&batchId=${madeBatch.id}`); step('국가별 버전: 목록과 국가 선택지', s === 200 && b.data.variants.length === 0 && b.data.markets.length > 1, JSON.stringify(b).slice(0, 200))
  ;[s, b] = await call('batches/localize', { brandId: 7, batchId: madeBatch.id, itemId: fileItem, primaryLocale: 'ko-KR', targets: ['ja-JP'] }); step('국가별 버전: 보류한 항목은 거절', s === 409, JSON.stringify(b))
  ;[s, b] = await call(`batches/item?brandId=7&batchId=${madeBatch.id}`); const openItem = b.data.rows.find(row => row.id !== fileItem && row.content)?.id
  ;[s, b] = await call('batches/localize', { brandId: 7, batchId: madeBatch.id, itemId: openItem, primaryLocale: 'ko-KR', targets: ['ja-JP'] }); step('국가별 버전: AI 키가 없으면 번역본은 대기로 남김', s === 200 && b.data.waiting === 1 && b.data.variants.some(v => v.locale === 'ja-JP' && v.waiting), JSON.stringify(b).slice(0, 300))
  ;[s, b] = await call('generation?brandId=7&itemId=' + fileItem); step('파일 생성 내역', s === 200 && b.data.jobs.length === 0 && b.data.generateEnabled === true && Object.keys(b.data.engines).length === 3, JSON.stringify(b).slice(0, 200))
  const engineReady = b.data.engines.image.ready
  ;[s, b] = await call('generation', { brandId: 7, itemId: fileItem, contentType: 'image', prompt: '점검용 이미지', count: 1 })
  step(engineReady ? '파일 생성 요청' : '파일 생성: 엔진 미설정이면 사유 안내', engineReady ? s === 200 && b.data.jobs.length === 1 : s === 409 && /설정/.test(b.message), s + ' ' + JSON.stringify(b).slice(0, 160))
  ;[s, b] = await call('avatars', { brandId: 7, title: '점검 아바타', script: '오늘은 세럼을 소개할게요.', imageUrl: 'https://example.com/portrait.jpg', durationSeconds: 15, rightsConfirmed: false }); step('아바타: 권한 확인 없이는 저장 거절', s === 422, JSON.stringify(b))
  ;[s, b] = await call('avatars', { brandId: 7, title: '점검 아바타', script: '오늘은 세럼을 소개할게요.', imageUrl: 'https://example.com/portrait.jpg', durationSeconds: 15, rightsConfirmed: true }); step('아바타: 제작안 저장', s === 200 && b.data.plan.revision === 1, JSON.stringify(b).slice(0, 200))
  const avatarPlan = b.data?.plan?.id
  ;[s, b] = await call('avatars?brandId=7'); step('아바타: 목록과 검수 항목 6개', s === 200 && b.data.plans.length === 1 && b.data.reviewChecks.length === 6, JSON.stringify(b).slice(0, 200))
  ;[s, b] = await call('avatars/voice', { brandId: 7, planId: avatarPlan }); step('아바타: 음성 엔진 미설정이면 사유와 함께 거절', s === 409 && /Typecast/.test(b.message), JSON.stringify(b))
  ;[s, b] = await call('avatars/video', { brandId: 7, planId: avatarPlan, voiceApproved: true }); step('아바타: 음성 확인 전에는 영상 거절', s === 409, JSON.stringify(b))
  ;[s, b] = await call('posts/winner', { brandId: 7, postId: 999999 }); step('우수 소재: 없는 발행물은 거절', s === 404, JSON.stringify(b))
  ;[s, b] = await call('library?brandId=7'); step('레퍼런스 라이브러리: 공용 목록과 분류', s === 200 && Array.isArray(b.data.entries) && b.data.categories.length > 1, JSON.stringify(b).slice(0, 200))
  ;[s, b] = await call('library?brandId=7&scope=brand&sort=newest'); step('레퍼런스 라이브러리: 브랜드 목록', s === 200 && Array.isArray(b.data.entries), JSON.stringify(b).slice(0, 200))
  ;[s, b] = await call('library/save', { brandId: 7, entryId: 999999 }); step('레퍼런스 라이브러리: 없는 자료 저장은 거절', s === 404, JSON.stringify(b))
  ;[s, b] = await call('library/search?brandId=7&q=' + encodeURIComponent('세럼')); step('레퍼런스 새로 찾기: 검색 키가 없으면 실행하지 못했다고 알림', s === 200 && b.data.videos.length === 0 && b.data.unavailable.length > 0, JSON.stringify(b).slice(0, 240))
  ;[s, b] = await call('references/lookup?brandId=7&url=' + encodeURIComponent('https://example.com/a')); step('레퍼런스 주소 불러오기: 허용하지 않는 주소는 거절', s === 422, JSON.stringify(b))
  ;[s, b] = await call('keywords', { brandId: 7, topic: '수분 세럼', market: '한국' }); step('키워드 추천: AI 키 없으면 사유 안내', s === 502 && /AI/.test(b.message), s + ' ' + JSON.stringify(b))
  ;[s, b] = await call('drafts/naver?brandId=7&itemId=999999'); step('네이버 발행: 없는 글은 404', s === 404, s + ' ' + JSON.stringify(b))
  ;[s, b] = await call('report/markets?brandId=7'); step('시장별 성과: 집계 여부를 그대로 알림', s === 200 && typeof b.data.available === 'boolean' && (b.data.available ? Array.isArray(b.data.countries) : true), JSON.stringify(b).slice(0, 160))
  ;[s, b] = await call('analyze', { brandId: 7, kind: 'shortform', text: '세럼을 반쪽만 바르고 비교합니다. 결과를 보여줍니다.' }); step('빠른 분석: AI 키 없으면 사유 안내', s === 502 && /AI/.test(b.message), s + ' ' + JSON.stringify(b))
  ;[s, b] = await call('metrics/refresh', { brandId: 7 }); step('지표 새로고침: 발행 콘텐츠가 없으면 0건', s === 200 && b.data.checked === 0 && b.data.updated === 0, JSON.stringify(b))
  ;[s, b] = await call('seo/sites?brandId=7'); step('검색 순위: Google 미연결 브랜드는 안내만', s === 200 && b.data.googleConnected === false && b.data.sites.length === 0, JSON.stringify(b.data || b))
  ;[s, b] = await call('seo/rank', { brandId: 7, siteUrl: 'https://example.invalid/', days: 28, keywords: [] }); step('검색 순위: Google 미연결이면 조회 거절', s === 409 && /Google/.test(b.message), s + ' ' + b.message)
  ;[s, b] = await call('seo/naver-rank', { brandId: 7, blogUrl: 'localcheck', keywords: ['점검'] }); step('네이버 순위: 검색 키가 없으면 사유 안내', s === 409 && /네이버/.test(b.message) && !/NAVER_CLIENT/.test(b.message), s + ' ' + b.message)
  ;[s, b] = await call('flows/steps?brandId=7&flowId=999999'); step('자동 응답 단계: 없는 규칙은 404', s === 404, s + ' ' + JSON.stringify(b))
  ;[s, b] = await call('flows/steps', { brandId: 7, accountId: 999999, name: '점검 규칙', steps: [{ type: 'comment_reply', variants: ['감사합니다'] }] }); step('자동 응답 단계: 이 브랜드 계정이 아니면 저장 거절', s === 422 || s === 403, s + ' ' + JSON.stringify(b))
  ;[s, b] = await call('accounts/connect?brandId=7'); step('계정 연결: 플랫폼별 설정 여부와 이 브랜드 계정 목록', s === 200 && b.data.loginAllowed === true && b.data.platforms.length === 6 && b.data.platforms.every(row => row.configured === false) && Array.isArray(b.data.accounts), JSON.stringify(b).slice(0, 300))
  ;[s, b] = await call('accounts/connect', { brandId: 7, platform: 'youtube' }); step('계정 연결: 앱 키가 없으면 사유 안내', s === 409 && /설정/.test(b.message), s + ' ' + JSON.stringify(b))
  ;[s, b] = await call('accounts/connect', { brandId: 7, accountId: 999999, feature: 'publish' }); step('계정 재동의: 없는 계정은 404', s === 404, s + ' ' + JSON.stringify(b))
  ;[s, b] = await call('open', { brandId: 7, path: '/posts/' }); const ticket = b.data?.url
  step('로그인 없이 열기 티켓', s === 200 && ticket?.startsWith(CONTENTFLOW_ORIGIN + '/unified/enter?ticket='), s + ' ' + b.message)
  if (ticket) { const enter = await fetch(ticket.replace(CONTENTFLOW_ORIGIN, LOCAL), { redirect: 'manual' }); const cookie = (enter.headers.get('set-cookie') || '').split(';')[0]
    step('티켓으로 세션 발급', enter.status === 303 || enter.status === 302, enter.status + ' → ' + enter.headers.get('location'))
    const page = await fetch(LOCAL + '/posts/', { headers: { cookie }, redirect: 'manual' }); step('세션으로 예약 화면 열림', page.status === 200, page.status)
    const admin = await fetch(LOCAL + '/admin/', { headers: { cookie }, redirect: 'manual' }); step('같은 세션으로 관리자 화면은 로그인 폼만 나옴', /name="password"/.test(await admin.text()), admin.status)
    const again = await fetch(ticket.replace(CONTENTFLOW_ORIGIN, LOCAL), { redirect: 'manual' }); step('티켓 재사용 거절', again.status >= 400 || !(again.headers.get('set-cookie') || '').includes('contentflow_user_session'), again.status) }
  for (const [kind, body] of [['shortform', { platform: 'instagram', package: true }], ['image', { platform: 'instagram' }], ['article', {}]]) { [s, b] = await call('drafts/' + kind, { brandId: 7, planItemId: plan.itemId, ...body }); step(`${kind} 초안: AI 키 없는 서버에서 이유를 알려줌`, s === 502 && /AI API 키/.test(b.message), s + ' ' + b.message) }
  ;[s, b] = await call('workspace?brandId=7&campaignId=camp1'); step('실패한 생성은 제작물로 남지 않음', b.data?.derivatives?.length === 0, 'derivatives ' + b.data?.derivatives?.length)
  ;[s, b] = await call('metricool?brandId=7'); step('Metricool 자동 업로드: 설정 목록과 선택지', s === 200 && Array.isArray(b.data.configs) && b.data.options.networks.length === 6 && b.data.editEnabled === true, s + ' ' + JSON.stringify(b).slice(0, 200))
  ;[s, b] = await call('metricool/save', { brandId: 7, name: '점검 설정', token: 'local-check-token-0', metricoolBrandId: '123', folderId: 'folder_check-1', subfolderKeyword: '', networks: ['instagram'], tone: '친근한', language: '한국어', mediaType: 'reel', keywords: '', customPrompt: '', delayHours: 2 })
  const metricoolId = b.data?.config?.id; step('Metricool 자동 업로드: 꺼진 상태로 저장되고 토큰은 돌아오지 않음', s === 200 && b.data.config.active === false && !JSON.stringify(b).includes('local-check-token-0'), s + ' ' + JSON.stringify(b).slice(0, 200))
  ;[s, b] = await call('metricool/delete', { brandId: 7, configId: metricoolId || 999999 }); step('Metricool 자동 업로드: 삭제', s === 200, s + ' ' + JSON.stringify(b))
  ;[s, b] = await call('metricool/run', { brandId: 7, configId: 999999 }); step('Metricool 자동 업로드: 없는 설정은 404', s === 404, s + ' ' + JSON.stringify(b))
  ;[s, b] = await call('accounts/connect?brandId=7'); const instagram = b.data?.accounts?.find(item => item.platform === 'instagram')
  if (instagram) { const steps = [{ type: 'comment_reply', variants: ['감사합니다'] }, { type: 'condition', branches: [{ keyword: '가격', action: 'dm_text', variants: ['가격표입니다'] }, { keyword: '', action: 'comment_reply', variants: ['DM으로 문의주세요'] }] }]
    ;[s, b] = await call('flows/steps', { brandId: 7, accountId: instagram.id, name: '점검 단어별 분기', steps }); const flowId = b.data?.flow?.id
    step('자동 응답: 단어별 분기 저장', s === 200 && b.data.editable === true && JSON.stringify(b.data.steps) === JSON.stringify(steps), s + ' ' + JSON.stringify(b).slice(0, 220))
    ;[s, b] = await call(`flows/steps?brandId=7&flowId=${flowId}`); step('자동 응답: 저장한 분기를 그대로 다시 읽음', s === 200 && JSON.stringify(b.data.steps) === JSON.stringify(steps), s + ' ' + JSON.stringify(b).slice(0, 220))
    ;[s, b] = await call('flows/steps', { brandId: 7, flowId, name: '점검 단어별 분기', steps: [steps[1], steps[0]] }); step('자동 응답: 분기 뒤에 다른 단계를 두면 거절', s === 422, s + ' ' + JSON.stringify(b)) }
  else step('자동 응답: 단어별 분기 저장 (Instagram 계정 필요)', false, '점검용 Instagram 계정이 없습니다')
  role = 'Analyst'
  ;[s, b] = await call('inbox?brandId=7&channel=dm'); step('Analyst 읽기 가능', s === 200)
  ;[s, b] = await call('drafts/article', { brandId: 7, planItemId: plan.itemId }); step('Analyst 생성 거절', s === 403, s)
  // Last, because issuing a new connection replaces the one the steps above used.
  role = 'Manager'; [s, b] = await call('provision?brandId=7'); step('연결 자동 발급: Manager에게는 목록을 주지 않음', s === 200 && b.data.available === false && !b.data.brands, s + ' ' + JSON.stringify(b))
  role = 'Owner'
  if (!provisionKey) { [s, b] = await call('provision', { brandId: 7, createBrand: true }); step('연결 자동 발급: 키가 없으면 꺼져 있음', s === 409, s + ' ' + JSON.stringify(b)) }
  else { [s, b] = await call('provision?brandId=7'); step('연결 자동 발급: Owner는 제작 브랜드 목록을 봄', s === 200 && b.data.available === true && b.data.brands.length > 0, s + ' ' + JSON.stringify(b).slice(0, 200))
    const existing = b.data?.brands?.[0]
    ;[s, b] = await call('provision', { brandId: 7, createBrand: true, permissions: { allowGenerate: true } }); step('연결 자동 발급: 새 제작 브랜드를 만들어 연결', s === 200 && b.data.brandName === '점검 브랜드', s + ' ' + JSON.stringify(b))
    ;[s, b] = await call('workspace?brandId=7'); step('연결 자동 발급: 새 연결로 바뀌고 허용한 기능만 켜짐', s === 200 && b.data.brandName === '점검 브랜드' && b.data.generateEnabled === true && b.data.messagesEnabled === false, s + ' ' + JSON.stringify(b).slice(0, 260))
    ;[s, b] = await call('provision', { brandId: 7, createBrand: true }); step('연결 자동 발급: 같은 이름의 브랜드는 다시 만들지 않음', s === 409, s + ' ' + JSON.stringify(b))
    ;[s, b] = await call('provision', { brandId: 7, targetBrandId: existing?.id, permissions: { allowMessages: true } }); step('연결 자동 발급: 기존 제작 브랜드 선택', s === 200 && b.data.brandName === existing?.name, s + ' ' + JSON.stringify(b)) }
} catch (e) { step('스크립트 오류', false, e.stack) } finally { server.closeAllConnections(); await new Promise(r => server.close(r)) }
console.log(out.filter(Boolean).length + '/' + out.length + ' passed')
process.exit(out.every(Boolean) ? 0 : 1)
