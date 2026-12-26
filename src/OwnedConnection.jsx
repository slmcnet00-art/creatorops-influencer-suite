import { useEffect, useState } from 'react'

const PERMISSIONS = [
  ['allowGenerate', '초안 만들기', '숏폼 대본·이미지 기획·글 초안. AI 사용 비용이 생깁니다.'],
  ['allowPublish', '예약 만들기·수정', '예약 콘텐츠, 대량 제작 예약, 폴더 자동 스캔, 자동 응답 규칙을 바꿉니다.'],
  ['allowMessages', '댓글 답글·DM 보내기', '이 화면에서 쓴 답글과 답장을 실제 채널로 보냅니다.'],
  ['allowLogin', '채널 계정 연결·재동의', '새 계정 연결과 권한 동의를 이 화면에서 시작합니다.'],
  ['allowPublishNow', '즉시 발행', '예약을 기다리지 않고 바로 채널에 올립니다.'],
]
const DEFAULTS = { allowGenerate: true, allowPublish: true, allowMessages: true, allowLogin: true, allowPublishNow: false }

// Which production brand this brand uses. With server-side issuing on, Owner·Admin pick or create it here.
// 을/를 by the last character's final consonant; names ending in something else keep the neutral form.
const objectParticle = name => { const code = String(name || '').trim().slice(-1).charCodeAt(0); return code >= 0xac00 && code <= 0xd7a3 ? ((code - 0xac00) % 28 ? '을' : '를') : '을(를)' }
export default function OwnedConnection({ brand, remote, canWrite, request, onConnected }) {
  const [info, setInfo] = useState(null), [target, setTarget] = useState(''), [allow, setAllow] = useState(DEFAULTS), [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [confirming, setConfirming] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    request(`provision?brandId=${encodeURIComponent(brand.id)}`, undefined, controller.signal).then(result => { if (!controller.signal.aborted) { setInfo(result); setTarget(current => current || (result.brands?.find(item => item.name === remote?.brandName || item.name === brand.name) ? String(result.brands.find(item => item.name === remote?.brandName || item.name === brand.name).id) : '')) } })
      .catch(e => { if (e.name !== 'AbortError') setInfo({ available: false, configured: true, failed: e.message }) })
    return () => controller.abort()
  }, [brand.id, brand.name, remote?.brandName, request])
  const send = async (path, body, message) => { if (busy) return; setBusy(true); setError('')
    try { const data = await request(path, { brandId: brand.id, ...body }); setCode(''); setConfirming(false); onConnected(`제작 브랜드 "${data.brandName}"${objectParticle(data.brandName)} ${message}`) } catch (e) { setError(e.message) } finally { setBusy(false) } }
  const issue = () => send('provision', { ...(target === 'new' ? { createBrand: true } : { targetBrandId: Number(target) }), permissions: allow }, target === 'new' ? '새로 만들어 연결했습니다.' : '연결했습니다.')
  const picked = info?.brands?.find(item => String(item.id) === target)?.name
  const nameTaken = info?.brands?.some(item => item.name === brand.name.trim())
  const codeForm = <form className="oc-code" onSubmit={event => { event.preventDefault(); send('connections', { code: code.trim() }, '연결했습니다.') }}>
    <label>브랜드 연결 코드<input type="password" value={code} onChange={event => setCode(event.target.value)} autoComplete="off" maxLength={110}/></label>
    <button className="iw-button iw-primary" disabled={busy || !code.trim()}>현재 브랜드에 연결</button></form>
  return <section className="iw-connect-panel on" aria-label="제작 브랜드 연결">
    <h2>자체 제작에 사용할 브랜드</h2>
    <p>현재 브랜드: <strong>{brand.name}</strong> · {remote?.connected ? <>연결된 제작 브랜드: <strong>{remote.brandName}</strong> · 만료 {remote.expiresAt ? String(remote.expiresAt).slice(0, 10) : '미확인'}</> : '연결된 제작 브랜드가 없습니다.'}</p>
    <p>연결은 브랜드 단위입니다. 한 번 연결하면 이 브랜드를 담당하는 팀원 모두가 같은 제작 브랜드를 봅니다. 연결은 90일 뒤 만료되며, 같은 방법으로 다시 연결하면 됩니다.</p>
    {error && <p role="alert" className="iw-alert">{error}</p>}
    {!info && <p className="iw-context" role="status">연결 방법을 확인하는 중…</p>}
    {info?.failed && <p className="iw-alert" role="status">{info.failed}</p>}
    {info?.available && canWrite && <div className="on-issue">
      <label>제작 브랜드<select value={target} onChange={event => { setTarget(event.target.value); setConfirming(false) }}><option value="">선택</option>{info.brands.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}{!nameTaken && <option value="new">새로 만들기: {brand.name}</option>}</select></label>
      {target && target !== 'new' && info.brands.find(item => String(item.id) === target)?.name !== brand.name.trim() && <p className="iw-context" role="status">이름이 현재 브랜드와 다릅니다. 연결하면 그 제작 브랜드의 채널 계정·예약·대화가 이 브랜드 팀원에게 보입니다.</p>}
      <fieldset><legend>이 화면에서 허용할 기능</legend>{PERMISSIONS.map(([key, label, hint]) => <label key={key} className="on-allow"><input type="checkbox" checked={allow[key]} onChange={event => setAllow({ ...allow, [key]: event.target.checked })}/><span><strong>{label}</strong><small>{hint}</small></span></label>)}</fieldset>
      {confirming ? <div className="op-confirm" role="group" aria-label="연결 확인"><span>{remote?.connected && picked !== remote.brandName ? `지금 연결된 "${remote.brandName}" 대신 ` : ''}{target === 'new' ? `제작 브랜드 "${brand.name}"을(를) 새로 만들어 연결합니다.` : `"${picked}" 브랜드를 ${remote?.connected && picked === remote.brandName ? '선택한 허용 범위로 다시 연결합니다.' : '연결합니다.'}`}</span>
        <button type="button" className="iw-button iw-primary" disabled={busy} onClick={issue}>{busy ? '연결 중…' : '연결'}</button><button type="button" className="iw-button" disabled={busy} onClick={() => setConfirming(false)}>취소</button></div>
        : <div className="iw-actions"><button type="button" className="iw-button iw-primary" disabled={!target} onClick={() => setConfirming(true)}>{remote?.connected ? '이 설정으로 다시 연결' : '연결'}</button></div>}
      <p className="iw-context">허용 범위를 바꾸려면 원하는 항목을 고른 뒤 다시 연결하면 됩니다. 채널 계정은 연결 후 「자체 제작 → 채널 계정」에서 추가합니다.</p>
    </div>}
    {info && !info.available && info.configured && !info.failed && <p className="iw-context" role="status">제작 브랜드 선택과 변경은 Owner·Admin이 이 화면에서 합니다.</p>}
    {info && !info.configured && <>
      <p className="iw-context" role="status">이 서버에는 연결 자동 발급이 아직 켜져 있지 않아, 제작 서버(ContentFlow)에서 발급한 연결 코드가 필요합니다. 두 서버에 같은 발급 키를 설정하면 이 화면에서 바로 브랜드를 고를 수 있습니다(GO_LIVE.md 참고).</p>
      {remote?.connectionUrl && <a className="iw-button" href={remote.connectionUrl} target="_blank" rel="noreferrer">제작 서버에서 연결 코드 발급</a>}
      {canWrite && codeForm}</>}
    {info?.available && canWrite && <details><summary>발급받은 연결 코드로 연결</summary>{codeForm}</details>}
  </section>
}
