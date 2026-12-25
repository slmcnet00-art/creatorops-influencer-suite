// Server messages an operator can run into, rewritten as what to do next. Anything not listed is
// shown as the server sent it.
const OPERATOR_MESSAGES = [
  [/active administrator .* policy is required|policy is required for this stage/i, "이 AI 기능은 관리자 화면에서 정책을 '활성'으로 설정해야 사용할 수 있습니다. Owner 또는 Admin에게 요청해주세요."],
  [/LLM Ops encryption is not configured/i, '서버에 AI 암호화 키(LLM_OPS_ENCRYPTION_KEY)가 설정되지 않아 AI 기능을 쓸 수 없습니다. 서버 환경변수를 확인해주세요.'],
  [/Workspace authentication is not configured/i, '서버에 데이터베이스 연결 정보가 설정되지 않았습니다. 서버 환경변수를 확인해주세요.'],
  [/must be saved to the shared workspace before sending/i, '캠페인이 아직 팀 공유 DB에 저장되지 않았습니다. 저장 상태를 확인한 뒤 다시 발송해주세요.'],
  [/daily outreach limit of (\d+)/i, (match) => `이 캠페인의 하루 발송 한도 ${match[1]}건에 도달했습니다. 내일(한국 시간) 다시 발송할 수 있습니다.`],
  [/This role cannot use this workspace feature/i, '현재 역할로는 이 기능을 사용할 수 없습니다. 관리자에게 권한을 요청해주세요.'],
  [/Too many requests/i, '요청이 너무 많습니다. 1분 뒤 다시 시도해주세요.'],
]

export function operatorMessage(serverMessage) {
  const text = String(serverMessage ?? '')
  for (const [pattern, copy] of OPERATOR_MESSAGES) {
    const match = text.match(pattern)
    if (match) return typeof copy === 'function' ? copy(match) : copy
  }
  return ''
}
