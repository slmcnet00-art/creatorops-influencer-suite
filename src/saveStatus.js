// Turns a save result that is neither "saved" nor a merge conflict into what the sync badge shows,
// including the next thing the operator should do.
const FAILURES = {
  auth_required: { mode: 'auth', label: '로그인이 만료되었습니다', detail: '변경사항이 팀 DB에 저장되지 않고 있습니다. 다시 로그인하면 자동 저장이 이어집니다.' },
  forbidden: { mode: 'error', label: '저장 권한이 없습니다', detail: '이 계정으로는 변경사항을 팀 DB에 저장할 수 없습니다. 관리자에게 권한을 요청해주세요.' },
  invalid: { mode: 'error', label: '저장할 대상을 확인하지 못했습니다', detail: '브랜드를 다시 선택한 뒤 저장을 확인해주세요.' },
}

export function saveFailureStatus(result = {}, scope = '') {
  const known = FAILURES[result.status]
  const prefix = scope ? `${scope} ` : ''
  if (known) return { ...known, label: `${prefix}${known.label}`, updatedAt: '' }
  return { mode: 'error', label: `${prefix}저장 실패`, detail: result.message || '네트워크 연결을 확인한 뒤 다시 시도해주세요.', updatedAt: '' }
}

// The snapshot saved, but tables derived from it (UTM rows, contact points, rates) did not.
export function derivedSyncWarning(result = {}) {
  const failed = [
    result.dataRoomRawSync?.status === 'failed' ? 'UTM 추적 로그' : '',
    result.creatorOperationsSync?.status === 'failed' ? '크리에이터 연락처·단가' : '',
  ].filter(Boolean)
  return failed.length ? `${failed.join(', ')} 테이블 동기화에 실패했습니다. 화면 데이터는 저장되었고 다음 저장 때 다시 시도합니다.` : ''
}
