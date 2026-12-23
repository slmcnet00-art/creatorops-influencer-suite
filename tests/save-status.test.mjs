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

test('SYNC-2: 저장·감시 effect는 세션 객체가 아니라 사용자 ID에 의존한다', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const region = source.slice(source.indexOf('const result = await saveCloudWorkspace(workspace'), source.indexOf('const result = await saveBrandCloudWorkspace(brandId'))
  assert.ok(region.length > 0)
  assert.ok(!/\}, \[authSession,/.test(source))
  assert.match(source, /\}, \[authUserId, backendConfig\.hasSupabase, backendConfig\.workspaceId, canManagePermissions, cloudWorkspaceLoaded, saveRetryTick, setWorkspace, workspace\]\)/)
})

test('저장 실패는 다음 편집을 기다리지 않고 간격을 늘려가며 다시 시도한다', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.match(source, /if \(saveRetryCountRef\.current < 8\) \{\s*const delay = Math\.min\(15_000 \* 2 \*\* saveRetryCountRef\.current, 120_000\)/)
  assert.match(source, /syncPendingRef\.current\.full = false\n\s*saveRetryCountRef\.current = 0/)
})
