import { useEffect, useState } from 'react'
import { ExternalLink, RefreshCw, Send } from 'lucide-react'
import { contentflowLink } from '../shared/integratedWorkspace.js'

const CHANNEL = {
  comment: { name: '댓글', reply: '공개 답글', placeholder: '댓글 아래에 공개로 달릴 답글을 입력하세요', send: '답글 달기', empty: '답할 댓글이 없습니다' },
  dm: { name: 'DM', reply: '비공개 DM', placeholder: '상대에게만 보이는 DM을 입력하세요', send: 'DM 보내기', empty: '답할 DM이 없습니다' },
}
const STATUS = [['unresolved', '답장 필요'], ['resolved', '완료'], ['all', '전체']]
const PLATFORM = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', facebook: 'Facebook', threads: 'Threads' }
const when = value => value ? new Date(value).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '시각 미확인'

// One channel at a time: a comment reply is public, a DM is private, and the two are never mixed.
export function OwnedInbox({ brandId, channel, canWrite, request }) {
  const copy = CHANNEL[channel]
  const [status, setStatus] = useState('unresolved'), [data, setData] = useState(null), [selectedId, setSelectedId] = useState(null)
  const [draft, setDraft] = useState(''), [busy, setBusy] = useState(''), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const [tick, setTick] = useState(0)
  const reload = () => setTick(value => value + 1)
  useEffect(() => {
    const controller = new AbortController()
    request(`inbox?brandId=${encodeURIComponent(brandId)}&channel=${channel}&status=${status}${selectedId ? '&threadId=' + selectedId : ''}`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setData(result); setError('') } })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') { setError(e.message); setSelectedId(null) } })
    return () => controller.abort()
  }, [brandId, channel, status, selectedId, tick, request])
  const act = async (label, operation) => { if (busy) return; setBusy(label); setError(''); setNotice(''); try { await operation() } catch (e) { setError(e.message) } finally { setBusy('') } }
  const selected = data?.selected, thread = selected?.thread
  const canSend = canWrite && data?.replyEnabled && thread?.canReply
  const blockedReason = !thread ? '' : !canWrite ? '답장 권한이 없는 계정입니다.' : !data?.replyEnabled ? '이 제작 브랜드 연결은 조회 전용입니다. ContentFlow에서 "댓글 답글·DM 답장 보내기 허용"을 켠 연결 코드로 다시 연결하면 여기서 보낼 수 있습니다.' : !thread.canReply ? '이 채널은 플랫폼 공식 API로 답장할 수 없습니다.' : ''
  const send = () => act('send', async () => {
    const result = await request('inbox/reply', { brandId, threadId: thread.id, message: draft })
    if (!result.sent) throw Error(result.detail || '플랫폼에서 발송을 거절했습니다.')
    setDraft(''); setNotice(`${copy.reply}을 보냈습니다.`); reload()
  })
  const resolve = next => act('status', async () => { await request('inbox/status', { brandId, threadId: thread.id, status: next }); reload() })
  const sync = () => act('sync', async () => {
    const result = await request('inbox/sync', { brandId })
    setNotice(`새 메시지 ${result.newMessages}건을 가져왔습니다.${result.failedAccounts?.length ? ` 실패한 계정: ${result.failedAccounts.join(', ')}` : ''}`); reload()
  })
  const account = (data?.accounts || []).filter(item => item.active)
  const blockedAccounts = account.filter(item => channel === 'dm' ? item.platform === 'instagram' && item.messagesBlocked : item.commentsBlocked)

  return <section className="oi" aria-label={`자체 채널 ${copy.name}`}>
    <div className="oi-toolbar">
      <div role="group" aria-label="대화 상태" className="oi-filter">{STATUS.map(([id, label]) => <button type="button" key={id} aria-pressed={status === id} onClick={() => { setStatus(id); setSelectedId(null) }}>{label}{id === 'unresolved' && data ? ` ${data.counts[channel].unresolved}` : ''}</button>)}</div>
      <span className="oi-spacer"/>
      {canWrite && data?.replyEnabled && <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={sync}><RefreshCw size={14}/>{busy === 'sync' ? '가져오는 중…' : '새 메시지 가져오기'}</button>}
    </div>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}</p>}
    {data && !account.length && <p className="iw-alert" role="status">연결된 채널 계정이 없습니다. 채널 계정 탭에서 계정을 먼저 연결하세요.</p>}
    {blockedAccounts.map(item => <p className="iw-alert" role="status" key={item.id}>{item.name} ({PLATFORM[item.platform] || item.platform}): {channel === 'dm' ? item.messagesBlocked : item.commentsBlocked}</p>)}
    <div className="oi-grid">
      <ul className="oi-list" aria-label={`${copy.name} 목록`}>
        {!data && !error && <li className="oi-empty">불러오는 중…</li>}
        {data && !data.threads.length && <li className="oi-empty">{status === 'unresolved' ? copy.empty : '해당하는 대화가 없습니다'}</li>}
        {(data?.threads || []).map(item => <li key={item.id}><button type="button" aria-current={item.id === selectedId ? 'true' : undefined} onClick={() => { setSelectedId(item.id); setDraft(''); setNotice('') }}>
          <span className="oi-row"><strong>{item.displayName}</strong><time dateTime={item.lastMessageAt || undefined}>{when(item.lastMessageAt)}</time></span>
          <span className="oi-preview">{item.preview || '(내용 없음)'}</span>
          <span className="oi-row"><small>{PLATFORM[item.platform] || item.platform} · {item.accountName}</small>{item.unread > 0 && <span className="wc-chip wc-chip-info">새 글 {item.unread}</span>}{item.status === 'resolved' && <span className="wc-chip wc-chip-ok">완료</span>}</span>
        </button></li>)}
        {data?.hasMore && <li className="oi-empty">최근 100건만 표시합니다.</li>}
      </ul>
      <div className="oi-thread">
        {!thread && <p className="oi-empty">왼쪽에서 {copy.name}을 선택하세요.</p>}
        {thread && <>
          <header className="oi-thread-head"><div><strong>{thread.displayName}</strong><small>{PLATFORM[thread.platform] || thread.platform} · {thread.accountName}{channel === 'comment' && thread.subject ? ` · ${thread.subject}` : ''}</small></div>
            {canWrite && data.replyEnabled && <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => resolve(thread.status === 'resolved' ? 'unresolved' : 'resolved')}>{thread.status === 'resolved' ? '답장 필요로 되돌리기' : '완료 처리'}</button>}</header>
          <ol className="oi-messages">{selected.messages.map(message => <li key={message.id} data-direction={message.direction}><p>{message.text}</p><small>{message.direction === 'outbound' ? '우리 계정' : message.senderName || thread.displayName} · {when(message.sentAt)}{message.deliveryStatus === 'demo_sent' ? ' · 데모 (실제 발송 아님)' : ''}</small></li>)}</ol>
          {canSend ? <form className="oi-reply" onSubmit={event => { event.preventDefault(); if (draft.trim()) send() }}>
            <label>{copy.reply}<textarea value={draft} maxLength={2000} rows={3} placeholder={copy.placeholder} onChange={event => setDraft(event.target.value)}/></label>
            <div className="oi-row"><small>{channel === 'comment' ? '누구나 볼 수 있는 답글로 게시됩니다.' : '상대에게만 전달됩니다.'} · {draft.length}/2000</small><button type="submit" className="iw-button iw-primary" disabled={Boolean(busy) || !draft.trim()}><Send size={14}/>{busy === 'send' ? '보내는 중…' : copy.send}</button></div>
          </form> : <p className="iw-context" role="status">{blockedReason}</p>}
        </>}
      </div>
    </div>
  </section>
}

const STEP = { comment_reply: '공개 답글', dm_text: 'DM 발송', follow_gate: '팔로우 확인 후 DM', delay: '대기', condition: '조건 분기' }

function RuleForm({ rule, accounts, brandId, request, onDone, onCancel }) {
  const [form, setForm] = useState({ accountId: rule?.accountId ?? accounts[0]?.id ?? '', name: rule?.name || '', keyword: rule?.keyword || '', replyText: rule?.replyText || '', dmText: rule?.dmText || '' })
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const set = key => event => setForm({ ...form, [key]: event.target.value })
  const platform = rule?.platform || accounts.find(item => String(item.id) === String(form.accountId))?.platform
  const save = async event => {
    event.preventDefault(); if (busy) return; setBusy(true); setError('')
    try { await request('flows/save', { brandId, ...(rule ? { flowId: rule.id } : { accountId: Number(form.accountId) }), name: form.name, keyword: form.keyword, replyText: form.replyText, dmText: platform === 'instagram' ? form.dmText : '' }); onDone(rule ? '규칙을 저장했습니다.' : '규칙을 만들었습니다. 꺼진 상태로 저장되며, 확인 후 켜세요.') }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return <form className="op-editor" onSubmit={save}>
    {!rule && <label>계정<select value={form.accountId} required onChange={set('accountId')}>{accounts.map(item => <option key={item.id} value={item.id}>{PLATFORM[item.platform] || item.platform} · {item.name}</option>)}</select></label>}
    <label>규칙 이름<input value={form.name} maxLength={120} required onChange={set('name')}/></label>
    <label>댓글에 이 단어가 있으면<input value={form.keyword} maxLength={120} placeholder="비워 두면 모든 댓글" onChange={set('keyword')}/></label>
    <label>공개 답글 (댓글 아래에 누구나 보이게 달림)<textarea rows={3} value={form.replyText} maxLength={2000} onChange={set('replyText')}/></label>
    {platform === 'instagram' ? <label>DM (댓글 단 사람에게만 전달됨)<textarea rows={4} value={form.dmText} maxLength={2000} onChange={set('dmText')}/></label> : <p className="iw-context">이 플랫폼은 DM 자동 발송을 지원하지 않아 공개 답글만 설정합니다.</p>}
    {error && <p role="alert" className="iw-alert">{error}</p>}
    <div className="iw-actions"><button type="button" className="iw-button" onClick={onCancel}>취소</button><button type="submit" className="iw-button iw-primary" disabled={busy || !(form.replyText.trim() || form.dmText.trim())}>{busy ? '저장 중…' : '저장'}</button></div>
  </form>
}

export function OwnedAutomations({ brandId, canWrite, request }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [notice, setNotice] = useState(''), [tick, setTick] = useState(0), [editing, setEditing] = useState(null), [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    request(`flows?brandId=${encodeURIComponent(brandId)}`, undefined, controller.signal).then(result => { if (!controller.signal.aborted) setData(result) }).catch(e => { if (e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request, tick])
  const canEdit = canWrite && data?.editEnabled
  const done = message => { setEditing(null); setNotice(message); setError(''); setTick(value => value + 1) }
  const toggle = async flow => { if (busy) return; setBusy(true); setError(''); setNotice(''); const turnOn = !flow.active; try { await request('flows/toggle', { brandId, flowId: flow.id, active: turnOn }); done(turnOn ? '규칙을 켰습니다. 조건에 맞는 댓글에 자동으로 발송됩니다.' : '규칙을 껐습니다.') } catch (e) { setError(e.message) } finally { setBusy(false) } }
  const native = contentflowLink('/flows/')
  return <section className="op" aria-label="댓글·DM 자동 응답 규칙">
    <div className="iw-section-heading"><div><h2>자동 응답 규칙</h2><p>댓글이 달렸을 때 공개 답글과 DM을 각각 어떻게 보낼지 정합니다. 팔로우 확인·조건 분기·문구 여러 개가 들어간 규칙은 ContentFlow 편집기에서 다룹니다.</p></div>
      <div className="iw-actions">{native && <a className="iw-button" href={native} target="_blank" rel="noreferrer">고급 편집기<ExternalLink size={13}/></a>}{canEdit && data.accounts.length > 0 && <button type="button" className="iw-button iw-primary" onClick={() => { setEditing('new'); setNotice('') }}>규칙 만들기</button>}</div></div>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}</p>}
    {data && !data.liveEnabled && <p className="iw-alert" role="status">자동 발송이 서비스 설정에서 꺼져 있습니다. 규칙을 만들고 고칠 수는 있지만 켤 수 없고, 댓글 답글과 DM은 자동으로 나가지 않습니다.</p>}
    {data && canWrite && !data.editEnabled && <p className="iw-context" role="status">이 제작 브랜드 연결은 조회 전용입니다. ContentFlow에서 "댓글 답글·DM 답장 보내기 허용"을 켠 연결 코드로 다시 연결하면 여기서 규칙을 만들고 켤 수 있습니다.</p>}
    {editing === 'new' && <div className="wc-card op-check"><div className="wc-card-head"><h2>새 규칙</h2></div><div style={{ padding: '0 18px 12px' }}><RuleForm accounts={data.accounts} brandId={brandId} request={request} onDone={done} onCancel={() => setEditing(null)}/></div></div>}
    <div className="iw-table-wrap"><table><thead><tr><th>규칙</th><th>계정</th><th>조건</th><th>공개 답글</th><th>DM</th><th>상태</th><th><span className="visually-hidden">작업</span></th></tr></thead><tbody>
      {(data?.flows || []).map(flow => { const text = types => flow.steps.filter(step => types.includes(step.type)).map(step => step.text || STEP[step.type]).join(' / '); const edit = contentflowLink(flow.editUrl); const open = editing === flow.id; return [
        <tr key={flow.id}><td><strong>{flow.name}</strong></td><td>{PLATFORM[flow.platform] || flow.platform} · {flow.accountName}</td><td>{flow.keyword ? `"${flow.keyword}" 포함 댓글` : '모든 댓글'}</td>
          <td>{flow.repliesToComment ? text(['comment_reply']) : '보내지 않음'}</td><td>{flow.sendsDm ? text(['dm_text', 'follow_gate']) : '보내지 않음'}</td>
          <td><span className={`wc-chip wc-chip-${flow.active ? 'ok' : 'type'}`}>{flow.active ? '켜짐' : '꺼짐'}</span></td>
          <td><div className="iw-actions">{canEdit && <button type="button" className="iw-button" disabled={busy} onClick={() => toggle(flow)}>{flow.active ? '끄기' : '켜기'}</button>}{canEdit && flow.simple ? <button type="button" className="iw-button" aria-expanded={open} onClick={() => { setEditing(open ? null : flow.id); setNotice('') }}>{open ? '닫기' : '수정'}</button> : edit && <a className="iw-button" href={edit} target="_blank" rel="noreferrer">{flow.simple ? '열기' : '고급 편집'}<ExternalLink size={13}/></a>}</div></td></tr>,
        open && <tr key={flow.id + ':edit'} className="op-editor-row"><td colSpan={7}><RuleForm key={flow.id} rule={flow} accounts={data.accounts} brandId={brandId} request={request} onDone={done} onCancel={() => setEditing(null)}/></td></tr>,
      ] })}
    </tbody></table>{!data && !error && <div className="iw-empty"><p>불러오는 중…</p></div>}{data && !data.flows.length && <div className="iw-empty"><h3>자동 응답 규칙이 없습니다</h3><p>규칙이 없으면 댓글과 DM은 받은편지함에서 직접 답합니다.</p></div>}</div>
  </section>
}

export function OwnedAccounts({ brandId, canWrite, request }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [tick, setTick] = useState(0), [busy, setBusy] = useState(0), [confirmId, setConfirmId] = useState(null)
  // Pausing stops publishing and scanning for the account, so it asks once more; resuming does not.
  const setActive = async (item, active) => { if (busy) return; setBusy(item.id); setError(''); try { await request('accounts/' + (active ? 'resume' : 'pause'), { brandId, accountId: item.id }); setConfirmId(null); setTick(value => value + 1) } catch (e) { setError(e.message) } finally { setBusy(0) } }
  useEffect(() => {
    const controller = new AbortController()
    request(`inbox?brandId=${encodeURIComponent(brandId)}&channel=all&status=unresolved`, undefined, controller.signal).then(result => { if (!controller.signal.aborted) setData(result) }).catch(e => { if (e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request, tick])
  const manage = contentflowLink('/accounts/')
  const state = blocked => blocked ? <span className="wc-chip wc-chip-warn" title={blocked}>확인 필요</span> : <span className="wc-chip wc-chip-ok">사용 가능</span>
  return <section aria-label="채널 계정">
    <div className="iw-section-heading"><div><h2>채널 계정</h2><p>이 브랜드로 발행하고 댓글·DM을 주고받는 SNS 계정입니다. 계정 로그인과 권한 동의는 각 플랫폼 인증이 필요해 ContentFlow에서 진행합니다.</p></div>{manage && <a className="iw-button" href={manage} target="_blank" rel="noreferrer">계정 연결·재동의<ExternalLink size={13}/></a>}</div>
    {error && <p role="alert" className="iw-alert">{error}</p>}
    <div className="iw-table-wrap"><table><thead><tr><th>계정</th><th>플랫폼</th><th>연결</th><th>댓글</th><th>DM</th><th>토큰 만료</th>{canWrite && <th><span className="visually-hidden">켜고 끄기</span></th>}</tr></thead><tbody>
      {(data?.accounts || []).map(item => <tr key={item.id}><td><strong>{item.name}</strong></td><td>{PLATFORM[item.platform] || item.platform}</td><td><span className={`wc-chip wc-chip-${item.active ? 'ok' : 'danger'}`}>{item.active ? '연결됨' : '중지됨'}</span></td><td>{state(item.commentsBlocked)}</td><td>{item.platform === 'instagram' ? state(item.messagesBlocked) : '지원 안 함'}</td><td>{item.tokenExpiresAt ? new Date(item.tokenExpiresAt).toLocaleDateString('ko-KR') : '미확인'}</td>{canWrite && <td>{!item.active ? <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setActive(item, true)}>{busy === item.id ? '켜는 중…' : '다시 켜기'}</button> : confirmId !== item.id ? <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setConfirmId(item.id)}>일시 중지</button> : <span className="op-confirm" role="group" aria-label="일시 중지 확인">이 계정의 발행·자동 스캔이 멈춥니다.<button type="button" className="iw-button op-danger" disabled={Boolean(busy)} onClick={() => setActive(item, false)}>{busy === item.id ? '멈추는 중…' : '중지'}</button><button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setConfirmId(null)}>그만두기</button></span>}</td>}</tr>)}
    </tbody></table>{!data && !error && <div className="iw-empty"><p>불러오는 중…</p></div>}{data && !data.accounts.length && <div className="iw-empty"><h3>연결된 계정이 없습니다</h3><p>계정을 연결해야 예약·발행과 댓글·DM을 쓸 수 있습니다.</p></div>}</div>
  </section>
}
