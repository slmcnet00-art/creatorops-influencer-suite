import test from 'node:test'
import assert from 'node:assert/strict'
import { derivedSyncWarning, saveFailureStatus } from '../src/saveStatus.js'
import { compareAndSwapSnapshot } from '../src/snapshotConcurrency.js'

test('저장 실패 상태는 배지에 오류와 다음 행동으로 표시된다', () => {
  assert.equal(saveFailureStatus({ status: 'auth_required' }).mode, 'auth')
  assert.match(saveFailureStatus({ status: 'auth_required' }).detail, /다시 로그인/)
  assert.equal(saveFailureStatus({ status: 'forbidden' }, '브랜드').label, '브랜드 저장 권한이 없습니다')
  assert.equal(saveFailureStatus({ status: 'invalid' }).mode, 'error')
  assert.equal(saveFailureStatus({ status: 'weird', message: 'boom' }).detail, 'boom')
  assert.equal(saveFailureStatus({ status: 'forbidden' }).updatedAt, '')
})

test('파생 테이블 동기화 실패를 문구로 드러낸다', () => {
  assert.equal(derivedSyncWarning({ dataRoomRawSync: { status: 'synced' }, creatorOperationsSync: { status: 'synced' } }), '')
  assert.match(derivedSyncWarning({ dataRoomRawSync: { status: 'failed' } }), /UTM 추적 로그/)
  assert.match(derivedSyncWarning({ dataRoomRawSync: { status: 'failed' }, creatorOperationsSync: { status: 'failed' } }), /UTM 추적 로그, 크리에이터 연락처·단가/)
})

// Minimal PostgREST stand-in: `updateReturns` is what the conditional UPDATE yields.
function client(row, updateReturns) {
  const chain = (result) => { const q = { eq: () => q, select: () => q, maybeSingle: async () => result }; return q }
  return { from: () => ({ update: () => chain({ data: updateReturns, error: null }), insert: () => chain({ data: updateReturns, error: null }), select: () => chain({ data: row, error: null }) }) }
}

test('RLS에 막힌 저장은 충돌이 아니라 권한 없음으로 보고된다', async () => {
  const version = '2026-11-25T00:00:00.000Z'
  const blocked = await compareAndSwapSnapshot(client({ payload: { a: 1 }, updated_at: version }, null), 't', { workspace_id: 'w' }, { a: 2 }, version)
  assert.equal(blocked.status, 'forbidden')
  // Someone else really did save: still a conflict.
  const raced = await compareAndSwapSnapshot(client({ payload: { a: 3 }, updated_at: '2026-11-25T00:00:05.000Z' }, null), 't', { workspace_id: 'w' }, { a: 2 }, version)
  assert.equal(raced.status, 'conflict')
})
