import test from 'node:test'
import assert from 'node:assert/strict'
import { isIntegratedWorkspace, contentflowLink, productionBoard, productionDetails, productionVersionLabel } from '../shared/integratedWorkspace.js'

test('integrated entry is isolated from existing CreatorOps paths', () => {
  assert.equal(isIntegratedWorkspace('/workspace'), true)
  assert.equal(isIntegratedWorkspace('/workspace/'), true)
  // One entrance: every app path opens the unified workspace; only /classic keeps the old menu.
  for (const path of ['/', '/workspaces', '/login']) assert.equal(isIntegratedWorkspace(path), true)
  for (const path of ['/classic', '/classic/']) assert.equal(isIntegratedWorkspace(path), false)
})
test('production board preserves real statuses including failed and unknown, never invents approval', () => {
  const board = productionBoard({ plans: [{ id: 1, sourceKey: 'c:v', status: 'review_required' }], derivatives: [{ id: 2, sourceKey: 'c:v', status: 'draft_generated' }, { id: 3, sourceKey: 'c:v', status: 'draft_hold' }, { id: 4, sourceKey: 'c:v', status: 'future-state' }] }, 'c')
  assert.equal(board.find(x => x.id === 'preparing').rows.length, 1)
  assert.equal(board.find(x => x.id === 'review').rows.length, 1)
  assert.equal(board.find(x => x.id === 'scheduled').rows.length, 0)
  assert.equal(board.find(x => x.id === 'attention').rows.length, 2)
})
test('campaign board excludes other campaigns and unattributed brand posts, retains zero metrics', () => {
  const remote = { plans: [{ id: 1, itemId: 10, sourceKey: 'c:v', status: 'review_required' }, { id: 2, itemId: 11, sourceKey: 'cc:v' }], derivatives: [{ id: 3, itemId: 12, sourceKey: 'c:v', status: 'draft_approved' }], posts: [{ id: 4, itemId: 12, status: 'done', metrics: { views: 0 } }, { id: 5, itemId: 99, status: 'done' }, { id: 6, status: 'pending' }] }
  const rows = productionBoard(remote, 'c').flatMap(g => g.rows)
  assert.deepEqual(rows.map(r => r.id).sort(), [1, 3, 4])
  assert.equal(rows.find(r => r.id === 4).metrics.views, 0)
  assert.equal(productionBoard(remote).flatMap(g => g.rows).length, 6)
})
test('production record identities stay distinct and detail links stay on ContentFlow', () => {
  const rows = productionBoard({ plans: [{ id: 1, status: 'draft' }, { id: 1, status: 'draft' }], derivatives: [{ id: 1, status: 'draft_generated' }] }).flatMap(g => g.rows)
  assert.equal(rows.length, 2)
  assert.notEqual(rows[0].key, rows[1].key)
  assert.equal(contentflowLink('/unified/drafts/3'), 'https://contentbot-ep3b.onrender.com/unified/drafts/3')
  for (const url of ['javascript:alert(1)', 'https://other.example.com', '//other.example.com']) assert.equal(contentflowLink(url), null)
})
test('a generated result with an ambiguous done or pending status is not treated as published or scheduled', () => {
  const board = productionBoard({ derivatives: [{ id: 1, status: 'done' }, { id: 2, status: 'pending' }], posts: [{ id: 3, status: 'pending' }] })
  assert.equal(board.find(g => g.id === 'published').rows.length, 0)
  assert.equal(board.find(g => g.id === 'attention').rows.length, 2)
  assert.equal(board.find(g => g.id === 'scheduled').rows.length, 1)
})

test('same-title transfers remain distinct with execution conditions and exact derivative lineage',()=>{
  const remote={plans:[{id:'v1',itemId:100,title:'same',sourceKey:'c:v1',execution:{durationSeconds:30,objective:'reach',language:'ko',platforms:['youtube']},createdAt:'2026-12-21T00:00:00Z'},{id:'v2',itemId:101,title:'same',sourceKey:'c:v2',execution:{durationSeconds:90,objective:'mixed',language:'ja',platforms:['instagram']}}],derivatives:[{id:3,itemId:102,title:'same',sourceKey:'c:v1',status:'draft_generated'}]}
  const rows=productionBoard(remote,'c').flatMap(g=>g.rows)
  assert.equal(rows.length,3)
  assert.equal(rows.find(r=>r.id==='v1').recordLabel,'기획 #100')
  assert.match(rows.find(r=>r.id==='v2').conditionsLabel,/90초 · 노출·전환 · ja · Instagram/)
  assert.equal(rows.find(r=>r.id===3).sourceLabel,'원본 기획 #100')
  assert.equal(rows.find(r=>r.id==='v1').createdAt,'2026-12-21T00:00:00.000Z')
})

test('legacy or invalid metadata does not invent a timestamp, version or platform',()=>{
  const detail=productionDetails({recordKind:'draft',createdAt:'unknown',execution:{objective:'constructor',platforms:['constructor','invented']}})
  assert.deepEqual(detail,{recordLabel:'',sourceLabel:'',conditionsLabel:'',createdAt:null})
  assert.equal(productionDetails({recordKind:'draft',itemId:5,sourcePlanItemId:6}).sourceLabel,'원본 기획 #6')
})

test('production cards identify selected planning versions without confusing similar identifiers or unlinked records',()=>{
  const campaign={id:'c'}
  assert.equal(productionVersionLabel({sourceKey:'c:v1:wf2:abc'},campaign,'v1'),'현재 선택한 기획 버전')
  assert.equal(productionVersionLabel({sourceKey:'c:v10:wf2:abc'},campaign,'v1'),'이전 기획 버전')
  assert.match(productionVersionLabel({sourceKey:'c:v1'},campaign,null),/이전 전달 기록/)
  assert.equal(productionVersionLabel({sourceKey:'cc:v1'},campaign,'v1'),'')
  assert.equal(productionVersionLabel({},campaign,'v1'),'')
})

test('리포트의 자체 제작 탭은 발행 완료 콘텐츠만 집계하고 확인된 값만 더한다', async () => {
  const { ownedReportRows } = await import('../shared/integratedWorkspace.js')
  const remote = {
    plans: [{ id: 'p', itemId: 1, sourceKey: '9:plan', status: 'review_required' }],
    derivatives: [{ id: 'd', itemId: 1, sourceKey: '9:plan', status: 'draft_generated', contentType: 'shortform' }],
    posts: [
      { id: 'a', itemId: 1, sourceKey: '9:plan', status: 'done', title: '발행 A', url: 'https://example.com/a', metrics: { views: 100, likes: 5 } },
      { id: 'b', itemId: 1, sourceKey: '9:plan', status: 'done', title: '발행 B', metrics: {} },
      { id: 'c', itemId: 1, sourceKey: '9:plan', status: 'pending', title: '예약 C' },
      { id: 'x', itemId: 2, sourceKey: '8:other', status: 'done', metrics: { views: 999 } },
    ],
  }
  const report = ownedReportRows(remote, 9)
  assert.deepEqual(report.rows.map((row) => row.title), ['발행 A', '발행 B'])
  assert.deepEqual(report.totals.map((item) => [item.value, item.known]), [[100, 1], [5, 1], [null, 0]])
  assert.equal(report.inProgress, 2)
  assert.deepEqual(ownedReportRows({}, 9), { rows: [], totals: report.totals.map((item) => ({ label: item.label, value: null, known: 0 })), inProgress: 0 })
})
