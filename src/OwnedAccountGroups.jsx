import { useEffect, useState } from 'react'

const PLATFORM = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', facebook: 'Facebook', threads: 'Threads', twitter: 'X', wordpress: 'WordPress' }

// Account groups: a named set of the brand's channel accounts (several Instagram accounts, say). Scheduling can
// pick a group instead of one account. Deleting a group never touches the accounts or anything already scheduled.
export default function OwnedAccountGroups({ brandId, canWrite, request, accounts, reload }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [form, setForm] = useState(null), [busy, setBusy] = useState(false), [dropId, setDropId] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    request(`accounts/groups?brandId=${encodeURIComponent(brandId)}`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setData(result); setError('') } })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request, reload])
  const send = async body => { if (busy) return; setBusy(true); setError('')
    try { const result = await request('accounts/groups', { brandId, ...body }); setData({ ...data, groups: result.groups }); setForm(null); setDropId(null) } catch (e) { setError(e.message) } finally { setBusy(false) } }
  const toggle = id => setForm({ ...form, accountIds: form.accountIds.includes(id) ? form.accountIds.filter(item => item !== id) : [...form.accountIds, id] })
  const name = id => { const account = accounts.find(item => item.id === id); return account ? `${account.name} (${PLATFORM[account.platform] || account.platform})` : `계정 ${id}` }
  const editable = canWrite && data?.manageAllowed
  if (!accounts.length) return null
  return <section className="oag" aria-label="계정 그룹">
    <div className="oi-toolbar"><h3>계정 그룹 {data ? `${data.groups.length}개` : ''}</h3><span className="oi-spacer"/>
      {editable && !form && <button type="button" className="iw-button" onClick={() => setForm({ id: null, name: '', accountIds: [] })}>새 그룹</button>}</div>
    <p className="iw-context">같은 플랫폼 계정을 여러 개 묶어 두면, 예약할 때 그룹을 골라 계정마다 한 건씩 한 번에 만들 수 있습니다.{data && !data.manageAllowed ? ' 지금 연결은 "예약 만들기·수정"을 허용하지 않아 그룹을 바꿀 수 없습니다.' : ''}</p>
    {error && <p role="alert" className="iw-alert">{error}</p>}
    {form && <form className="op-editor oag-form" aria-label={form.id ? '계정 그룹 수정' : '새 계정 그룹'} onSubmit={event => { event.preventDefault(); send({ groupId: form.id || undefined, name: form.name, accountIds: form.accountIds }) }}>
      <label>그룹 이름<input value={form.name} maxLength={60} required onChange={event => setForm({ ...form, name: event.target.value })}/></label>
      <fieldset className="op-platforms"><legend>그룹에 넣을 계정</legend>{accounts.map(item => <label key={item.id}><input type="checkbox" checked={form.accountIds.includes(item.id)} onChange={() => toggle(item.id)}/>{name(item.id)}</label>)}</fieldset>
      <div className="iw-actions"><button type="button" className="iw-button" onClick={() => setForm(null)}>취소</button><button type="submit" className="iw-button iw-primary" disabled={busy || !form.name.trim() || !form.accountIds.length}>{busy ? '저장 중…' : '그룹 저장'}</button></div>
    </form>}
    {data && !data.groups.length && !form && <p className="iw-context" role="status">아직 만든 그룹이 없습니다.</p>}
    {data?.groups.length > 0 && <ul className="oag-list">{data.groups.map(group => <li key={group.id}>
      <div><strong>{group.name}</strong><small>{group.accountIds.length ? group.accountIds.map(name).join(' · ') : '계정 없음'}</small></div>
      {editable && (dropId === group.id
        ? <span className="iw-actions"><small>그룹만 지웁니다. 계정과 이미 만든 예약은 그대로입니다.</small><button type="button" className="iw-button" onClick={() => setDropId(null)}>취소</button><button type="button" className="iw-button iw-danger" disabled={busy} onClick={() => send({ groupId: group.id, remove: true })}>그룹 삭제</button></span>
        : <span className="iw-actions"><button type="button" className="iw-button" onClick={() => setForm({ id: group.id, name: group.name, accountIds: group.accountIds })}>수정</button><button type="button" className="iw-button" onClick={() => setDropId(group.id)}>삭제</button></span>)}
    </li>)}</ul>}
  </section>
}
