import { useEffect, useState } from 'react'
import { FolderPicker } from './OwnedAutoScan.jsx'

const NETWORK = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', facebook: 'Facebook', threads: 'Threads', twitter: 'X' }
const MEDIA = { reel: '릴스', short: '세로 숏폼', video: '일반 영상' }
const blank = { name: '', token: '', metricoolBrandId: '', folderId: '', folderName: '', subfolderKeyword: '', networks: ['instagram'], tone: '친근한', language: '한국어', mediaType: 'reel', keywords: '', customPrompt: '', delayHours: 1 }

function Editor({ options, brandId, request, onSaved, onCancel }) {
  const [form, setForm] = useState(blank), [brands, setBrands] = useState(null), [busy, setBusy] = useState(''), [error, setError] = useState('')
  const set = key => event => setForm({ ...form, [key]: event.target.value })
  const tokenReady = form.token.trim().length >= 10
  const lookup = async () => { if (busy || !tokenReady) return; setBusy('lookup'); setError('')
    try { const result = await request('metricool/brands', { brandId, token: form.token.trim() }); setBrands(result.brands); setForm(current => ({ ...current, metricoolBrandId: result.brands[0]?.id || '' })) } catch (e) { setBrands(null); setError(e.message) } finally { setBusy('') } }
  const ready = form.name.trim() && tokenReady && /^\d+$/.test(form.metricoolBrandId) && form.folderId && form.networks.length > 0 && Number.isInteger(form.delayHours) && form.delayHours >= 1 && form.delayHours <= 168
  const save = async event => { event.preventDefault(); if (busy || !ready) return; setBusy('save'); setError('')
    try { const body = { ...form }; delete body.folderName; await request('metricool/save', { brandId, ...body }); onSaved() } catch (e) { setError(e.message) } finally { setBusy('') } }
  return <form className="op-editor" onSubmit={save} aria-label="새 Metricool 자동 업로드">
    <label>설정 이름<input value={form.name} maxLength={80} required onChange={set('name')}/></label>
    <div className="or-fetch ob-wide"><label>Metricool 토큰 <small>Metricool 계정 설정의 API 토큰</small><input type="password" value={form.token} maxLength={500} required autoComplete="new-password" onChange={event => { setForm({ ...form, token: event.target.value, metricoolBrandId: '' }); setBrands(null) }}/></label>
      <button type="button" className="iw-button" disabled={Boolean(busy) || !tokenReady} onClick={lookup}>{busy === 'lookup' ? '확인 중…' : '토큰 확인·브랜드 불러오기'}</button></div>
    {brands && <label>Metricool 브랜드<select value={form.metricoolBrandId} required onChange={set('metricoolBrandId')}>{brands.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>}
    <div className="ob-wide"><FolderPicker brandId={brandId} request={request} value={form.folderId} name={form.folderName} emptyText="영상을 올려 둘 폴더를 골라주세요" onPick={folder => setForm({ ...form, folderId: folder.id, folderName: folder.name })}/></div>
    <label>하위 폴더 이름 <small>선택 · 이 이름의 하위 폴더만 봅니다</small><input value={form.subfolderKeyword} maxLength={80} onChange={set('subfolderKeyword')}/></label>
    <fieldset className="op-check ob-wide"><legend>올릴 채널</legend>{options.networks.map(key => <label key={key} className="op-check"><input type="checkbox" checked={form.networks.includes(key)} onChange={event => setForm({ ...form, networks: event.target.checked ? [...form.networks, key] : form.networks.filter(item => item !== key) })}/> {NETWORK[key] || key}</label>)}</fieldset>
    <label>영상 유형<select value={form.mediaType} onChange={set('mediaType')}>{options.mediaTypes.map(key => <option key={key} value={key}>{MEDIA[key] || key}</option>)}</select></label>
    <label>캡션 말투<select value={form.tone} onChange={set('tone')}>{options.tones.map(item => <option key={item}>{item}</option>)}</select></label>
    <label>캡션 언어<select value={form.language} onChange={set('language')}>{options.languages.map(item => <option key={item}>{item}</option>)}</select></label>
    <label>발견 후 예약까지(시간)<input type="number" min={1} max={168} value={form.delayHours} onChange={event => setForm({ ...form, delayHours: event.target.value === '' ? '' : Number(event.target.value) })}/></label>
    <label className="ob-wide">캡션에 넣을 키워드 <small>선택</small><input value={form.keywords} maxLength={300} onChange={set('keywords')}/></label>
    <label className="ob-wide">캡션 작성 지시 <small>선택</small><textarea rows={2} value={form.customPrompt} maxLength={1000} onChange={set('customPrompt')}/></label>
    <p className="iw-context ob-wide">설정은 꺼진 상태로 저장됩니다. 켜면 폴더에 이미 있는 영상까지 모두 새 영상으로 보고 Metricool에 예약하므로, 폴더를 확인한 뒤 켜주세요. 토큰은 제작 서버에 암호화해 저장하며 이 화면에 다시 표시되지 않습니다.</p>
    {error && <p role="alert" className="iw-alert ob-wide">{error}</p>}
    <div className="iw-actions ob-wide"><button type="button" className="iw-button" onClick={onCancel}>취소</button><button type="submit" className="iw-button iw-primary" disabled={Boolean(busy) || !ready}>{busy === 'save' ? '저장 중…' : '저장'}</button></div>
  </form>
}

// Drive folder → AI caption → scheduled through the brand's Metricool account.
export default function OwnedMetricool({ brandId, canWrite, request }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [notice, setNotice] = useState(''), [tick, setTick] = useState(0), [adding, setAdding] = useState(false), [busy, setBusy] = useState(0), [confirm, setConfirm] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    request(`metricool?brandId=${encodeURIComponent(brandId)}`, undefined, controller.signal).then(result => { if (!controller.signal.aborted) setData(result) }).catch(e => { if (e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request, tick])
  const canEdit = canWrite && data?.editEnabled
  const act = async (item, action, body, message) => { if (busy) return; setBusy(item.id); setError(''); setNotice('')
    try { const result = await request('metricool/' + action, { brandId, configId: item.id, ...body }); setConfirm(null); setNotice(typeof message === 'function' ? message(result) : message); setTick(value => value + 1) } catch (e) { setError(e.message) } finally { setBusy(0) } }
  return <section className="op om" aria-label="Metricool 자동 업로드">
    <div className="iw-section-heading"><div><h2>Metricool 자동 업로드</h2><p>Drive 폴더에 새 영상이 올라오면 AI가 캡션을 쓰고, 이 브랜드의 Metricool 계정으로 예약합니다. 채널을 직접 연결하지 않고 Metricool로 올릴 때 씁니다.</p></div>
      <div className="iw-actions">{canEdit && !adding && <button type="button" className="iw-button iw-primary" onClick={() => { setAdding(true); setNotice('') }}>설정 만들기</button>}</div></div>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}</p>}
    {data && !data.driveConnected && <p className="iw-alert" role="status">이 브랜드에 Google Drive가 연결돼 있지 않습니다. 「채널 계정」 탭에서 Drive를 연결해야 폴더를 고르고 설정을 켤 수 있습니다.</p>}
    {data && canWrite && !data.editEnabled && <p className="iw-context" role="status">이 제작 브랜드 연결은 예약 만들기·변경을 허용하지 않아 조회만 됩니다.</p>}
    {adding && data && <div className="wc-card op-check"><div className="wc-card-head"><h2>새 설정</h2></div><div><Editor options={data.options} brandId={brandId} request={request} onCancel={() => setAdding(false)} onSaved={() => { setAdding(false); setNotice('설정을 저장했습니다. 꺼진 상태이며, 폴더를 확인한 뒤 켜주세요.'); setTick(value => value + 1) }}/></div></div>}
    <div className="iw-table-wrap"><table><thead><tr><th>설정</th><th>채널</th><th>예약</th><th>처리한 영상</th><th>마지막 확인</th><th>상태</th>{canEdit && <th><span className="visually-hidden">작업</span></th>}</tr></thead><tbody>
      {(data?.configs || []).map(item => <tr key={item.id}><td><strong>{item.name}</strong><small>{item.subfolderKeyword ? `하위 폴더 "${item.subfolderKeyword}"` : '선택한 폴더 전체'}</small></td>
        <td>{item.networks.map(key => NETWORK[key] || key).join(', ') || '없음'}</td><td>발견 {item.delayHours}시간 뒤 · {MEDIA[item.mediaType] || item.mediaType}</td><td>{item.processedCount.toLocaleString('ko-KR')}개</td>
        <td>{item.lastScannedAt ? new Date(item.lastScannedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '아직 없음'}</td>
        <td><span className={`wc-chip wc-chip-${item.active ? 'ok' : 'type'}`}>{item.active ? '켜짐' : '꺼짐'}</span></td>
        {canEdit && <td>{confirm?.id === item.id ? <span className="op-confirm" role="group" aria-label="확인">{confirm.text}<button type="button" className={`iw-button${confirm.danger ? ' op-danger' : ' iw-primary'}`} disabled={Boolean(busy)} onClick={confirm.run}>{busy === item.id ? '처리 중…' : confirm.label}</button><button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setConfirm(null)}>취소</button></span>
          : <span className="oc-row-actions">
            {item.active ? <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => act(item, 'toggle', { active: false }, '설정을 껐습니다.')}>끄기</button>
              : <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setConfirm({ id: item.id, label: '켜기', text: '폴더에 있는 영상 중 아직 처리하지 않은 것을 모두 Metricool에 예약하기 시작합니다.', run: () => act(item, 'toggle', { active: true }, '설정을 켰습니다. 새 영상을 주기적으로 확인합니다.') })}>켜기</button>}
            <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setConfirm({ id: item.id, label: '지금 실행', text: '지금 폴더를 확인해 새 영상을 Metricool에 실제로 예약합니다.', run: () => act(item, 'run', {}, result => result.scheduled ? `새 영상 ${result.scheduled}개를 예약했습니다.` : '새 영상이 없습니다.') })}>지금 확인</button>
            <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setConfirm({ id: item.id, label: '삭제', danger: true, text: '설정과 저장된 토큰을 지웁니다. 이미 Metricool에 예약된 글은 그대로 남습니다.', run: () => act(item, 'delete', {}, '설정을 삭제했습니다.') })}>삭제</button></span>}</td>}</tr>)}
    </tbody></table>{!data && !error && <div className="iw-empty"><p>불러오는 중…</p></div>}{data && !data.configs.length && <div className="iw-empty"><h3>Metricool 자동 업로드 설정이 없습니다</h3><p>채널 계정을 직접 연결했다면 위의 폴더 자동 스캔만으로 충분합니다.</p></div>}</div>
  </section>
}
