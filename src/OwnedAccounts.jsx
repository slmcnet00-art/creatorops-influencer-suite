import { Fragment, useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import OwnedAccountGroups from './OwnedAccountGroups.jsx'

const PLATFORM = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', facebook: 'Facebook', threads: 'Threads', twitter: 'X', wordpress: 'WordPress', naver_blog: '네이버 블로그', meta_ad: 'Meta 광고' }
const FEATURE_TONE = { granted: 'ok', missing: 'warn', expired: 'danger', inactive: 'danger', unknown: '' }

// Channel accounts of the brand. Signing in and consenting happen on each platform's own screen, opened
// in a new tab straight from here; the tab closes itself and this list reloads when the operator returns.
export default function OwnedAccounts({ brandId, canWrite, request }) {
  const [data, setData] = useState(null), [connect, setConnect] = useState(null), [error, setError] = useState(''), [tick, setTick] = useState(0), [busy, setBusy] = useState(0), [confirmId, setConfirmId] = useState(null)
  const [openId, setOpenId] = useState(null), [starting, setStarting] = useState(''), [waiting, setWaiting] = useState(false)
  const [wordpress, setWordpress] = useState(null), [notice, setNotice] = useState(''), [dropId, setDropId] = useState(null)
  // Pausing stops publishing and scanning for the account, so it asks once more; resuming does not.
  const setActive = async (item, active) => { if (busy) return; setBusy(item.id); setError(''); try { await request('accounts/' + (active ? 'resume' : 'pause'), { brandId, accountId: item.id }); setConfirmId(null); setTick(value => value + 1) } catch (e) { setError(e.message) } finally { setBusy(0) } }
  useEffect(() => {
    const controller = new AbortController(), query = `?brandId=${encodeURIComponent(brandId)}`
    Promise.all([request(`inbox${query}&channel=all&status=unresolved`, undefined, controller.signal), request('accounts/connect' + query, undefined, controller.signal).catch(e => { if (e.name === 'AbortError') throw e; return null })])
      .then(([inbox, options]) => { if (!controller.signal.aborted) { setData(inbox); setConnect(options) } }).catch(e => { if (e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request, tick])
  // The consent tab is another site, so its result is not visible here: reload when the operator comes back.
  useEffect(() => {
    if (!waiting) return
    const refresh = () => { if (document.visibilityState === 'visible') { setWaiting(false); setTick(value => value + 1) } }
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh)
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh) }
  }, [waiting])
  const start = async (key, body) => {
    if (starting) return
    // Opened during the click itself; a window opened after the request would be blocked as a popup.
    const tab = window.open('about:blank', '_blank')
    setStarting(key); setError('')
    try {
      const { url } = await request('accounts/connect', { brandId, ...body })
      if (tab) { tab.opener = null; tab.location.replace(url) } else window.location.assign(url)
      setWaiting(true)
    } catch (e) { tab?.close(); setError(e.message) } finally { setStarting('') }
  }
  const saveWordpress = async event => { event.preventDefault(); if (busy) return; setBusy(-1); setError(''); setNotice('')
    try { const saved = await request('accounts/wordpress', { brandId, ...wordpress }); setWordpress(null); setNotice(`WordPress 「${saved.name}」을 연결했습니다.`); setTick(value => value + 1) } catch (e) { setError(e.message) } finally { setBusy(0) } }
  const disconnect = async item => { if (busy) return; setBusy(item.id); setError(''); setNotice('')
    try { await request('accounts/disconnect', { brandId, accountId: item.id }); setDropId(null); setOpenId(null); setNotice(`「${item.name}」 연결을 해제했습니다. 다시 쓰려면 새로 연결해주세요.`); setTick(value => value + 1) } catch (e) { setError(e.message) } finally { setBusy(0) } }
  const state = blocked => blocked ? <span className="wc-chip wc-chip-warn" title={blocked}>확인 필요</span> : <span className="wc-chip wc-chip-ok">사용 가능</span>
  const details = Object.fromEntries((connect?.accounts || []).map(item => [item.id, item]))
  const columns = canWrite ? 7 : 6
  return <section className="oc" aria-label="채널 계정">
    <div className="iw-section-heading"><div><h2>채널 계정</h2><p>이 브랜드로 발행하고 댓글·DM을 주고받는 SNS 계정입니다. 연결과 권한 동의는 각 플랫폼의 로그인 화면에서 하며, 여기서 바로 엽니다.</p></div></div>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}</p>}
    {waiting && <p role="status" className="iw-context oc-wait">새 탭에서 로그인과 동의를 마치고 돌아오면 목록을 새로 불러옵니다. <button type="button" className="iw-button" onClick={() => { setWaiting(false); setTick(value => value + 1) }}>지금 새로고침</button></p>}
    {canWrite && connect && <section className="wc-card oc-new" aria-label="새 계정 연결">
      <div className="wc-card-head"><h2>새 계정 연결</h2></div>
      <div className="oc-body">
        {!connect.loginAllowed ? <p className="iw-alert" role="status">지금 연결 코드는 통합 화면 로그인을 허용하지 않아 여기서 계정을 연결할 수 없습니다. 「제작 브랜드 연결」에서 "채널 계정 연결·재동의"를 허용해 다시 연결해주세요.</p> : <>
          <div className="oc-platforms">{connect.platforms.map(item => <button key={item.key} type="button" className="iw-button" disabled={!item.configured || Boolean(starting)} title={item.configured ? undefined : '이 플랫폼의 로그인 설정이 서비스에 아직 없습니다'} onClick={() => start(item.key, { platform: item.key })}>{starting === item.key ? '여는 중…' : item.label}{item.configured ? <ExternalLink size={13}/> : <small>설정 필요</small>}</button>)}</div>
          <p className="iw-context">플랫폼을 누르면 새 탭에서 그 플랫폼의 로그인·동의 화면이 열립니다. 비밀번호는 플랫폼에만 입력하며 이 화면에는 저장되지 않습니다.{connect.platforms.some(item => !item.configured) && ' 「설정 필요」로 표시된 플랫폼은 관리자가 서비스에 앱 키를 등록해야 쓸 수 있습니다.'}</p>
          <div className="oc-drive"><div><strong>Google Drive</strong><small>{connect.drive.connected ? `연결됨${connect.drive.email ? ' · ' + connect.drive.email : ''}` : '연결 안 됨'} · 예약 발행과 폴더 자동 스캔이 올릴 파일을 여기서 읽습니다.</small></div>
            <button type="button" className="iw-button" disabled={!connect.drive.configured || connect.drive.needsAccount || Boolean(starting)} title={!connect.drive.configured ? 'Google 로그인 설정이 서비스에 아직 없습니다' : connect.drive.needsAccount ? '채널 계정을 먼저 하나 연결해주세요' : undefined} onClick={() => start('drive', { platform: 'drive' })}>{starting === 'drive' ? '여는 중…' : connect.drive.connected ? '다른 계정으로 다시 연결' : 'Drive 연결'}<ExternalLink size={13}/></button></div>
        </>}
        {connect.manageAllowed && (wordpress ? <form className="op-editor oc-wordpress" onSubmit={saveWordpress} aria-label="WordPress 연결">
          <label>표시 이름<input value={wordpress.name} maxLength={80} required onChange={event => setWordpress({ ...wordpress, name: event.target.value })}/></label>
          <label>사이트 주소<input type="url" value={wordpress.siteUrl} maxLength={300} required placeholder="https://" onChange={event => setWordpress({ ...wordpress, siteUrl: event.target.value })}/></label>
          <label>WordPress 사용자 이름<input value={wordpress.username} maxLength={100} required autoComplete="off" onChange={event => setWordpress({ ...wordpress, username: event.target.value })}/></label>
          <label>애플리케이션 비밀번호<input type="password" value={wordpress.appPassword} maxLength={200} required autoComplete="new-password" onChange={event => setWordpress({ ...wordpress, appPassword: event.target.value })}/></label>
          <p className="iw-context ob-wide">로그인 비밀번호가 아니라 WordPress 관리자 → 사용자 → 프로필의 「애플리케이션 비밀번호」에서 만든 값을 넣습니다. 연결을 확인한 뒤 제작 서버에 암호화해 저장하며, 이 화면에는 다시 표시되지 않습니다.</p>
          <div className="iw-actions ob-wide"><button type="button" className="iw-button" onClick={() => setWordpress(null)}>취소</button><button type="submit" className="iw-button iw-primary" disabled={busy === -1 || !/^https:\/\/\S+$/.test(wordpress.siteUrl.trim())}>{busy === -1 ? '확인 중…' : '연결 확인 후 저장'}</button></div>
        </form> : <div><button type="button" className="iw-button" onClick={() => { setWordpress({ name: '', siteUrl: '', username: '', appPassword: '' }); setNotice('') }}>WordPress 연결</button></div>)}
      </div>
    </section>}
    <div className="iw-table-wrap"><table><thead><tr><th>계정</th><th>플랫폼</th><th>연결</th><th>댓글</th><th>DM</th><th>토큰 만료</th>{canWrite && <th><span className="visually-hidden">관리</span></th>}</tr></thead><tbody>
      {(data?.accounts || []).map(item => { const detail = details[item.id], open = openId === item.id; return <Fragment key={item.id}>
        <tr><td><strong>{item.name}</strong>{detail && <small>{detail.mode}</small>}</td><td>{PLATFORM[item.platform] || item.platform}</td><td><span className={`wc-chip wc-chip-${item.active ? 'ok' : 'danger'}`}>{item.active ? '연결됨' : '중지됨'}</span></td><td>{state(item.commentsBlocked)}</td><td>{item.platform === 'instagram' ? state(item.messagesBlocked) : '지원 안 함'}</td><td>{item.tokenExpiresAt ? new Date(item.tokenExpiresAt).toLocaleDateString('ko-KR') : '미확인'}</td>
          {canWrite && <td><span className="oc-row-actions">{detail && <button type="button" className={`iw-button${open ? ' selected' : ''}`} aria-expanded={open} onClick={() => setOpenId(open ? null : item.id)}>권한</button>}{!item.active ? <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setActive(item, true)}>{busy === item.id ? '켜는 중…' : '다시 켜기'}</button> : confirmId !== item.id ? <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setConfirmId(item.id)}>일시 중지</button> : <span className="op-confirm" role="group" aria-label="일시 중지 확인">이 계정의 발행·자동 스캔이 멈춥니다.<button type="button" className="iw-button op-danger" disabled={Boolean(busy)} onClick={() => setActive(item, false)}>{busy === item.id ? '멈추는 중…' : '중지'}</button><button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setConfirmId(null)}>취소</button></span>}</span></td>}</tr>
        {open && detail && <tr className="op-editor-row"><td colSpan={columns}><div className="oc-features" role="group" aria-label={`${item.name} 권한`}>
          <p className="iw-context">마지막 동의 {detail.consentTime}. 기능별로 플랫폼에서 받은 동의 상태입니다.{!detail.canReauthorize && ' 이 계정은 예전 방식으로 연결돼 권한만 다시 받을 수 없습니다. 위의 「새 계정 연결」에서 같은 플랫폼으로 다시 연결해주세요.'}</p>
          <ul>{detail.features.map(feature => <li key={feature.key}><strong>{feature.label}</strong><span className={`wc-chip${FEATURE_TONE[feature.state] ? ' wc-chip-' + FEATURE_TONE[feature.state] : ''}`}>{feature.status}</span>{detail.canReauthorize && connect.loginAllowed && <button type="button" className="iw-button" disabled={Boolean(starting)} onClick={() => start(`${item.id}:${feature.key}`, { accountId: item.id, feature: feature.key })}>{starting === `${item.id}:${feature.key}` ? '여는 중…' : feature.state === 'granted' ? '다시 동의' : '동의 받기'}<ExternalLink size={13}/></button>}</li>)}</ul>
          {connect.manageAllowed && (dropId !== item.id ? <div><button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setDropId(item.id)}>연결 해제</button></div> : <span className="op-confirm" role="group" aria-label="연결 해제 확인">저장된 로그인 정보를 지우고 이 계정의 예약 발행과 자동 응답을 멈춥니다.<button type="button" className="iw-button op-danger" disabled={Boolean(busy)} onClick={() => disconnect(item)}>{busy === item.id ? '해제 중…' : '해제'}</button><button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setDropId(null)}>취소</button></span>)}
        </div></td></tr>}
      </Fragment> })}
    </tbody></table>{!data && !error && <div className="iw-empty"><p>불러오는 중…</p></div>}{data && !data.accounts.length && <div className="iw-empty"><h3>연결된 계정이 없습니다</h3><p>계정을 연결해야 예약·발행과 댓글·DM을 쓸 수 있습니다.</p></div>}</div>
    <OwnedAccountGroups brandId={brandId} canWrite={canWrite} request={request} accounts={(connect?.accounts || []).map(item => ({ id: item.id, name: item.name, platform: item.platform }))} reload={tick}/>
  </section>
}
