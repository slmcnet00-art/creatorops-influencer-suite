import { useEffect, useState } from 'react'

const PLATFORM = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', facebook: 'Facebook', threads: 'Threads', twitter: 'X', wordpress: 'WordPress' }
const fresh = platforms => ({ folderId: '', folderName: '', platforms: platforms.slice(0, 1), mediaType: 'reel', tone: '친근한', keywords: '', mode: 'queue', startAt: '', intervalDays: 1, dailyLimit: 1, skipWeekends: false })

// Picks a Drive folder by walking down from the top of the brand's linked Drive.
export function FolderPicker({ brandId, request, value, name, onPick, title = '감시할 Drive 폴더', emptyText = '폴더를 고르지 않으면 Drive 전체를 봅니다' }) {
  const [trail, setTrail] = useState(null), [folders, setFolders] = useState([]), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const load = async next => { if (busy) return; setBusy(true); setError('')
    try { const parent = next.at(-1)?.id || 'root'; const result = await request(`autoscan/folders?brandId=${encodeURIComponent(brandId)}&parentId=${encodeURIComponent(parent)}`); setFolders(result.folders); setTrail(next); if (result.error) setError(result.error) } catch (e) { setError(e.message) } finally { setBusy(false) } }
  return <div className="op-files"><small>{title}</small>
    <span>{value ? name || '선택한 폴더' : emptyText}</span>
    {trail === null ? <button type="button" className="iw-button" disabled={busy} onClick={() => load([])}>{busy ? '불러오는 중…' : '폴더 고르기'}</button> : <>
      <div className="oa-trail"><button type="button" className="iw-button" disabled={busy} onClick={() => load([])}>내 드라이브</button>{trail.map((item, index) => <button type="button" className="iw-button" key={item.id} disabled={busy} onClick={() => load(trail.slice(0, index + 1))}>{item.name}</button>)}</div>
      {folders.length ? <ul className="oa-folders">{folders.map(folder => <li key={folder.id}><span>{folder.name}</span><button type="button" className="iw-button" disabled={busy} onClick={() => load([...trail, folder])}>열기</button><button type="button" className="iw-button iw-primary" onClick={() => { onPick(folder); setTrail(null) }}>이 폴더 선택</button></li>)}</ul> : !error && <p className="iw-context">하위 폴더가 없습니다.</p>}
    </>}
    {value && <button type="button" className="iw-button" onClick={() => onPick({ id: '', name: '' })}>폴더 선택 해제</button>}
    {error && <p role="alert" className="iw-alert">{error}</p>}
  </div>
}

function Editor({ account, options, brandId, request, onSaved }) {
  const [form, setForm] = useState(account.config ? { ...account.config, folderName: '' } : fresh(options.platforms)), [busy, setBusy] = useState(''), [error, setError] = useState('')
  const set = key => event => setForm({ ...form, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.type === 'number' ? Math.max(1, Math.floor(Number(event.target.value) || 1)) : event.target.value })
  const toggle = id => setForm({ ...form, platforms: form.platforms.includes(id) ? form.platforms.filter(item => item !== id) : [...form.platforms, id] })
  const run = async (label, body, message) => { if (busy) return; setBusy(label); setError(''); try { await request('autoscan/save', { brandId, accountId: account.id, ...body }); onSaved(message) } catch (e) { setError(e.message) } finally { setBusy('') } }
  const save = event => { event.preventDefault(); const { folderName: _name, active: _active, lastScannedAt: _last, ...rest } = form; void _name; void _active; void _last; run('save', { ...rest, active: true }, '자동 스캔 설정을 저장했습니다.') }
  return <form className="op-editor" onSubmit={save}>
    <FolderPicker brandId={brandId} request={request} value={form.folderId} name={form.folderName} onPick={folder => setForm({ ...form, folderId: folder.id, folderName: folder.name })}/>
    <fieldset className="op-platforms"><legend>발행 플랫폼</legend>{options.platforms.map(id => <label key={id}><input type="checkbox" checked={form.platforms.includes(id)} onChange={() => toggle(id)}/>{PLATFORM[id] || id}</label>)}</fieldset>
    <label>콘텐츠 유형<select value={form.mediaType} onChange={set('mediaType')}>{options.mediaTypes.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
    <label>문구 말투<select value={form.tone} onChange={set('tone')}>{options.tones.map(tone => <option key={tone}>{tone}</option>)}</select></label>
    <label>키워드<input value={form.keywords} maxLength={500} onChange={set('keywords')}/></label>
    <label>새 파일을 찾았을 때<select value={form.mode} onChange={set('mode')}>{options.modes.filter(item => item.id !== 'immediate' || options.publishNowEnabled || form.mode === 'immediate').map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
      <small>{form.mode === 'immediate' ? '사람 확인 없이 실제 채널에 바로 올라갑니다.' : form.mode === 'interval' ? '아래 조건에 맞춰 예약이 자동으로 잡히고, 예약 시간에 발행됩니다.' : '대기열에만 올리고 발행하지 않습니다.'}{!options.publishNowEnabled && ' "감지 즉시 발행"은 즉시 발행을 허용한 연결에서만 고를 수 있습니다.'}</small></label>
    {form.mode === 'interval' && <>
      <label>예약 시작 시각<input type="datetime-local" value={form.startAt} onChange={set('startAt')}/></label>
      <label>며칠 간격<input type="number" min={1} max={30} value={form.intervalDays} onChange={set('intervalDays')}/></label>
      <label>하루 최대 개수<input type="number" min={1} max={20} value={form.dailyLimit} onChange={set('dailyLimit')}/></label>
      <label className="od-check"><input type="checkbox" checked={form.skipWeekends} onChange={set('skipWeekends')}/>주말 제외</label></>}
    {error && <p role="alert" className="iw-alert">{error}</p>}
    <div className="iw-actions"><button type="submit" className="iw-button iw-primary" disabled={Boolean(busy) || !form.platforms.length}>{busy === 'save' ? '저장 중…' : account.config?.active ? '설정 저장' : '저장하고 켜기'}</button>
      {account.config?.active && <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => run('off', { active: false }, '자동 스캔을 껐습니다.')}>{busy === 'off' ? '끄는 중…' : '자동 스캔 끄기'}</button>}</div>
  </form>
}

// Drive folder auto-scan per channel account: new files in the folder become posts.
export function OwnedAutoScan({ brandId, canWrite, request }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [tick, setTick] = useState(0), [openId, setOpenId] = useState(null), [notice, setNotice] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    request(`autoscan?brandId=${encodeURIComponent(brandId)}`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setData(result); setError('') } })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request, tick])
  const mode = id => data.modes.find(item => item.id === id)?.label || id
  const editable = canWrite && data?.editEnabled
  return <section className="op" aria-label="폴더 자동 스캔">
    <div className="oi-toolbar"><h3>폴더 자동 스캔</h3></div>
    <p className="iw-context">Drive 폴더에 새 파일이 올라오면 문구를 만들어 예약 목록에 올립니다. 계정마다 하나씩 설정합니다.</p>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}</p>}
    {data && !editable && <p className="iw-context" role="status">{!canWrite ? '수정 권한이 없는 계정입니다.' : '이 제작 브랜드 연결은 조회 전용입니다. "예약 만들기·변경·취소 허용"을 켠 연결 코드로 다시 연결하면 여기서 설정할 수 있습니다.'}</p>}
    <div className="iw-table-wrap"><table><thead><tr><th>계정</th><th>상태</th><th>새 파일을 찾았을 때</th><th>마지막 확인</th><th><span className="visually-hidden">열기</span></th></tr></thead><tbody>
      {(data?.accounts || []).map(account => { const config = account.config, open = openId === account.id; return [
        <tr key={account.id}><td><strong>{account.name}</strong><small>{PLATFORM[account.platform] || account.platform}</small></td>
          <td><span className={`wc-chip wc-chip-${config?.active ? 'ok' : 'type'}`}>{config?.active ? '켜짐' : config ? '꺼짐' : '설정 없음'}</span></td>
          <td>{config ? mode(config.mode) : '-'}</td><td>{config?.lastScannedAt ? config.lastScannedAt.replace('T', ' ') : '기록 없음'}</td>
          <td>{editable && <button type="button" className="iw-button" aria-expanded={open} onClick={() => { setOpenId(open ? null : account.id); setNotice('') }}>{open ? '닫기' : '설정'}</button>}</td></tr>,
        open && <tr key={account.id + ':edit'} className="op-editor-row"><td colSpan={5}><Editor key={account.id} account={account} options={data} brandId={brandId} request={request} onSaved={message => { setNotice(message); setOpenId(null); setTick(value => value + 1) }}/></td></tr>,
      ] })}
    </tbody></table>
      {!data && !error && <div className="iw-empty"><p>불러오는 중…</p></div>}
      {data && !data.accounts.length && <div className="iw-empty"><h3>연결된 채널 계정이 없습니다</h3><p>채널 계정을 먼저 연결해주세요.</p></div>}
    </div>
  </section>
}
