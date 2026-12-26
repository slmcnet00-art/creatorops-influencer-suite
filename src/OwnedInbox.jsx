import { useEffect, useState, useRef } from 'react'
import { LayoutList, RefreshCw, Send, ShieldCheck, Zap } from 'lucide-react'
import { GuardianResult } from './OwnedPosts.jsx'

const CHANNEL = {
  comment: { name: '댓글', reply: '공개 답글', placeholder: '댓글 아래에 공개로 달릴 답글을 입력하세요', send: '답글 달기', empty: '답할 댓글이 없습니다' },
  dm: { name: 'DM', reply: '비공개 DM', placeholder: '상대에게만 보이는 DM을 입력하세요', send: 'DM 보내기', empty: '답할 DM이 없습니다' },
}
const STATUS = [['unresolved', '답장 필요'], ['automated', '자동 응답됨'], ['resolved', '완료'], ['all', '전체']]
const PLATFORM = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', facebook: 'Facebook', threads: 'Threads' }
const host = value => { try { return new URL(value).hostname } catch { return '링크' } }
const when = value => value ? new Date(value).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '시각 미확인'

// One channel at a time: a comment reply is public, a DM is private, and the two are never mixed.
export function OwnedInbox({ brandId, channel, canWrite, request, onRules }) {
  const copy = CHANNEL[channel]
  const [status, setStatus] = useState('unresolved'), [data, setData] = useState(null), [selectedId, setSelectedId] = useState(null)
  const [draft, setDraft] = useState(''), [busy, setBusy] = useState(''), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const [tick, setTick] = useState(0), [rules, setRules] = useState(null), [showTemplates, setShowTemplates] = useState(false), [check, setCheck] = useState(null)
  // The reply rules double as reply templates: their saved texts are the brand's own approved wording.
  useEffect(() => { const controller = new AbortController(); request(`flows?brandId=${encodeURIComponent(brandId)}`, undefined, controller.signal).then(result => { if (!controller.signal.aborted) setRules(result.flows || []) }).catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setRules([]) }); return () => controller.abort() }, [brandId, request])
  const templates = [...new Map((rules || []).flatMap(rule => [channel === 'comment' ? rule.replyText : rule.dmText].filter(Boolean).map(text => [text, { text, name: rule.name }]))).values()].slice(0, 20)
  const reload = () => setTick(value => value + 1), failedOpen = useRef(false) // keeps the reason visible after a failed open falls back to the list
  useEffect(() => {
    const controller = new AbortController()
    request(`inbox?brandId=${encodeURIComponent(brandId)}&channel=${channel}&status=${status}${selectedId ? '&threadId=' + selectedId : ''}`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setData(result); if (!failedOpen.current) setError(''); failedOpen.current = false } })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') { setError(e.message); if (selectedId) { failedOpen.current = true; setSelectedId(null) } } })
    return () => controller.abort()
  }, [brandId, channel, status, selectedId, tick, request])
  const act = async (label, operation) => { if (busy) return; setBusy(label); setError(''); setNotice(''); try { await operation() } catch (e) { setError(e.message) } finally { setBusy('') } }
  const selected = data?.selected, thread = selected?.thread
  const canSend = canWrite && data?.replyEnabled && thread?.canReply
  const blockedReason = !thread ? '' : !canWrite ? '답장 권한이 없는 계정입니다.' : !data?.replyEnabled ? '이 제작 브랜드 연결은 조회 전용입니다. 「제작 브랜드 연결」에서 "댓글 답글·DM 보내기"를 허용해 다시 연결하면 여기서 보낼 수 있습니다.' : !thread.canReply ? '이 채널은 플랫폼 공식 API로 답장할 수 없습니다.' : ''
  const send = () => act('send', async () => {
    const result = await request('inbox/reply', { brandId, threadId: thread.id, message: draft })
    if (!result.sent) throw Error(result.detail || '플랫폼에서 발송을 거절했습니다.')
    setDraft(''); setCheck(null); setNotice(`${copy.reply}을 보냈습니다.`); reload()
  })
  const precheck = () => act('check', async () => setCheck((await request('guardian/check', { brandId, title: '', caption: draft, hashtags: '', platforms: thread.platform ? [thread.platform] : [] })).guardian))
  const resolve = next => act('status', async () => { await request('inbox/status', { brandId, threadId: thread.id, status: next }); reload() })
  const sync = () => act('sync', async () => {
    const result = await request('inbox/sync', { brandId })
    setNotice(`새 메시지 ${result.newMessages}건을 가져왔습니다.${result.failedAccounts?.length ? ` 실패한 계정: ${result.failedAccounts.join(', ')}` : ''}`); reload()
  })
  const account = (data?.accounts || []).filter(item => item.active)
  const blockedAccounts = account.filter(item => channel === 'dm' ? item.platform === 'instagram' && item.messagesBlocked : item.commentsBlocked)

  return <section className="oi" aria-label={`자체 채널 ${copy.name}`}>
    <div className="oi-toolbar">
      <div role="group" aria-label="대화 상태" className="oi-filter">{STATUS.map(([id, label]) => <button type="button" key={id} aria-pressed={status === id} onClick={() => { setStatus(id); setSelectedId(null) }}>{label}{data && data.counts[channel][id] != null ? ` ${data.counts[channel][id]}` : ''}</button>)}</div>
      <span className="oi-spacer"/>
      {account.map(item => <span className="oi-account" key={item.id} title={PLATFORM[item.platform] || item.platform}>{PLATFORM[item.platform] || item.platform} · {item.name}</span>)}
      {onRules && <button type="button" className="iw-button oi-rules" onClick={onRules}><Zap size={14} aria-hidden="true"/>자동 응답 규칙{rules ? ` ${rules.length}` : ''}</button>}
      {canWrite && data?.replyEnabled && <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={sync}><RefreshCw size={14}/>{busy === 'sync' ? '가져오는 중…' : '새 메시지 가져오기'}</button>}
    </div>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}</p>}
    {data && !account.length && <p className="iw-alert" role="status">연결된 채널 계정이 없습니다. 채널 계정 탭에서 계정을 먼저 연결하세요.</p>}
    {blockedAccounts.map(item => <p className="iw-alert" role="status" key={item.id}>{item.name} ({PLATFORM[item.platform] || item.platform}): {channel === 'dm' ? item.messagesBlocked : item.commentsBlocked}</p>)}
    <div className={`oi-grid${thread ? ' has-side' : ''}`}>
      <ul className="oi-list" aria-label={`${copy.name} 목록`}>
        {!data && !error && <li className="oi-empty">불러오는 중…</li>}
        {data && !data.threads.length && <li className="oi-empty">{status === 'unresolved' ? copy.empty : '해당하는 대화가 없습니다'}</li>}
        {(data?.threads || []).map(item => <li key={item.id}><button type="button" aria-current={item.id === selectedId ? 'true' : undefined} onClick={() => { setSelectedId(item.id); setDraft(''); setNotice(''); setCheck(null); setShowTemplates(false) }}>
          <span className="oi-row"><strong>{item.displayName}</strong><time dateTime={item.lastMessageAt || undefined}>{when(item.lastMessageAt)}</time></span>
          <span className="oi-preview">{item.preview || '(내용 없음)'}</span>
          <span className="oi-row"><small>{PLATFORM[item.platform] || item.platform} · {item.accountName}</small>{item.unread > 0 && <span className="wc-chip wc-chip-info">새 글 {item.unread}</span>}{item.automation?.state === 'replied' && <span className="wc-chip wc-chip-ok">자동 응답됨</span>}{item.automation?.state === 'failed' && <span className="wc-chip wc-chip-danger">자동 응답 실패</span>}{item.status === 'resolved' && <span className="wc-chip wc-chip-type">완료</span>}</span>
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
            <label>{copy.reply}<textarea value={draft} maxLength={2000} rows={3} placeholder={copy.placeholder} onChange={event => { setDraft(event.target.value); setCheck(null) }}/></label>
            {showTemplates && <ul className="oi-templates" aria-label="답장 템플릿">{templates.length ? templates.map(item => <li key={item.text}><button type="button" onClick={() => { setDraft(item.text.slice(0, 2000)); setCheck(null); setShowTemplates(false) }}><small>「{item.name}」 규칙의 문구</small>{item.text}</button></li>) : <li className="oi-empty">{rules ? `자동 응답 규칙에 저장된 ${copy.name} 문구가 없습니다.` : '불러오는 중…'}</li>}</ul>}
            <div className="oi-row"><small>{channel === 'comment' ? '누구나 볼 수 있는 답글로 게시됩니다.' : '상대에게만 전달됩니다.'} · {draft.length}/2000</small><button type="button" className="iw-button" aria-expanded={showTemplates} onClick={() => setShowTemplates(value => !value)}><LayoutList size={14} aria-hidden="true"/>템플릿</button><button type="submit" className="iw-button iw-primary" disabled={Boolean(busy) || !draft.trim()} title={draft.trim() ? undefined : '내용을 입력하면 보낼 수 있습니다'}><Send size={14}/>{busy === 'send' ? '보내는 중…' : copy.send}</button></div>
          </form> : <p className="iw-context" role="status">{blockedReason}</p>}
        </>}
      </div>
      {thread && <aside className="oi-side" aria-label="이 대화">
        <h3>이 대화</h3>
        <section><h4>유입 콘텐츠</h4>{channel === 'comment' ? <p>{thread.subject && thread.subject !== '댓글' ? thread.subject : '게시물 제목 미확인'}</p> : thread.automation ? <><p>{thread.automation.sourceTitle || '게시물 제목 미확인'}</p>{thread.automation.sourceComment && <p className="oi-quote">이 댓글에서 시작: “{thread.automation.sourceComment}”</p>}</> : <p>이 DM이 댓글 자동 응답에서 시작됐다는 기록이 없습니다. 상대가 먼저 보낸 DM이거나, 기록 기능이 생기기 전에 보낸 자동 DM입니다.</p>}</section>
        <section><h4>자동 응답</h4>{thread.automation ? <ul className="oi-events">{thread.automation.events.map((event, index) => <li key={index}><span className={`wc-chip wc-chip-${event.success ? 'ok' : 'danger'}`}>{event.success ? '발송됨' : '실패'}</span><div><strong>{event.action}</strong><small>{event.rule ? `「${event.rule}」 규칙 · ` : ''}{when(event.at)}{event.error ? ` · ${event.error}` : ''}</small></div></li>)}</ul> : <p>{channel === 'comment' ? '이 댓글에 규칙이 자동으로 답한 기록이 없습니다.' : '이 상대에게 규칙이 자동으로 보낸 DM 기록이 없습니다.'}</p>}</section>
        <section><h4>전환 링크</h4>{selected.links?.length ? <ul className="oi-links">{selected.links.map((link, index) => <li key={index}><div><strong>클릭 {link.clicks.toLocaleString('ko-KR')}회</strong><small>{link.lastClickedAt ? `마지막 클릭 ${when(link.lastClickedAt)}` : '아직 열어보지 않음'} · 발송 {when(link.sentAt)}</small></div>{link.destination ? <a href={link.destination} target="_blank" rel="noreferrer" title={link.destination}>{host(link.destination)}</a> : <small>주소 미확인</small>}</li>)}</ul>
          : <p>{data.linkTracking ? '이 대화에 자동 DM으로 보낸 링크가 없습니다.' : '링크 클릭 집계가 꺼져 있습니다. ContentFlow에 공개 주소(LINK_TRACKING_BASE_URL)를 설정한 뒤 보내는 자동 DM부터 집계됩니다.'}</p>}
          {selected.links?.length > 0 && <p>미리보기용 자동 접속은 세지 않습니다. 같은 사람이 여러 번 열면 그만큼 올라갑니다.</p>}</section>
        <section><h4>발송 전 검수</h4>{canSend ? <><p>보내기 전에 과장·효능 표현을 확인합니다. 아무것도 발송하지 않습니다.</p><button type="button" className="iw-button" disabled={Boolean(busy) || !draft.trim()} onClick={precheck}><ShieldCheck size={14} aria-hidden="true"/>{busy === 'check' ? '검수 중…' : '작성한 답장 검수'}</button>{check && <GuardianResult guardian={check}/>}</> : <p>답장을 보낼 수 있는 대화에서 사용할 수 있습니다.</p>}</section>
      </aside>}
    </div>
  </section>
}
