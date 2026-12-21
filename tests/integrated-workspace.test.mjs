import test from 'node:test'
import assert from 'node:assert/strict'
import { isIntegratedWorkspace, contentflowLink, productionBoard } from '../shared/integratedWorkspace.js'

test('integrated entry is isolated from existing CreatorOps paths', () => {
  assert.equal(isIntegratedWorkspace('/workspace'), true)
  assert.equal(isIntegratedWorkspace('/workspace/'), true)
  for (const path of ['/', '/admin', '/workspaces', '/workspace-other']) assert.equal(isIntegratedWorkspace(path), false)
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
