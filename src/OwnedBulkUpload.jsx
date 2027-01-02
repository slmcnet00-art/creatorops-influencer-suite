import { useEffect, useMemo, useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { FolderPicker } from './OwnedAutoScan.jsx'
import { FormatSelect } from './OwnedFormats.jsx'
import { useFormats } from './useFormats.js'
import { applySheet, titleFromFile } from '../shared/bulkSheet.js'

const PLATFORM = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', facebook: 'Facebook' }
const PRIVACY = [['SELF_ONLY', '나만 보기'], ['MUTUAL_FOLLOW_FRIENDS', '친구'], ['FOLLOWER_OF_CREATOR', '팔로워'], ['PUBLIC_TO_EVERYONE', '모두 공개']]
const clock = value => value.replace('T', ' ')
const tomorrow = now => { const day = new Date(now + ':00Z'); day.setUTCDate(day.getUTCDate() + 1); return day.toISOString().slice(0, 10) + 'T18:00' }

// Many finished videos at once: pick from Drive, fill the text, choose channels and a rhythm, look over the whole plan, then schedule.
export function OwnedBulkUpload({ brandId, canWrite, request, onAccounts, onPosts }) {
  const formats = useFormats(brandId, request)
  const [data, setData] = useState(null), [error, setError] = useState(''), [notice, setNotice] = useState(''), [tick, setTick] = useState(0), [busy, setBusy] = useState('')
  const [folder, setFolder] = useState({ id: '', name: '', link: '' }), [files, setFiles] = useState(null), [more, setMore] = useState(false)
  const [rows, setRows] = useState({}), [common, setCommon] = useState({ caption: '', hashtags: '', formatId: null }), [sheet, setSheet] = useState(null), [sheetNote, setSheetNote] = useState('')
  const [form, setForm] = useState({ target: 'pick', accountIds: [], mediaType: 'short', spread: 'split', startAt: '', perDay: 1, minutesBetween: 120, staggerMinutes: 10, ai: false, ad: '', tiktokMode: 'draft', privacy: 'SELF_ONLY', name: '' })
  const [plan, setPlan] = useState(null), [cancelId, setCancelId] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    request(`posts/bulk?brandId=${encodeURIComponent(brandId)}`, undefined, controller.signal)
      .then(result => { if (controller.signal.aborted) return; setData(result); setForm(current => current.startAt ? current : { ...current, startAt: tomorrow(result.now), accountIds: result.accounts.filter(item => !item.problem).map(item => item.id) }) })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request, tick])
  const run = async (label, operation) => { if (busy) return; setBusy(label); setError(''); setNotice(''); try { await operation() } catch (e) { setError(e.message) } finally { setBusy('') } }
  // Anything that changes what would be scheduled takes the shown plan away, so only a plan just looked at can be confirmed.
  const change = update => { setForm(current => ({ ...current, ...update })); setPlan(null) }
  const edit = (id, update) => { setRows(current => ({ ...current, [id]: { ...current[id], ...update } })); setPlan(null) }
  const whole = (key, min) => event => change({ [key]: Math.max(min, Math.floor(Number(event.target.value) || 0)) })
  const load = () => run('files', async () => {
    const result = await request(`posts/bulk/files?${new URLSearchParams({ brandId: String(brandId), folder: folder.link.trim() || folder.id })}`)
    if (result.error) throw Error(result.error)
    setFiles(result.files); setMore(result.hasMore); setPlan(null)
    // Videos not sent before start ticked; one already scheduled or published has to be ticked by hand.
    setRows(Object.fromEntries(result.files.map((file, index) => [file.id, { on: !file.used && index < 100, title: titleFromFile(file.name), caption: '', hashtags: '', topic: '', formatId: null }])))
  })
  const chosen = useMemo(() => (files || []).filter(file => rows[file.id]?.on), [files, rows])
  const accounts = data?.accounts || [], group = form.target.startsWith('g:') ? data?.groups.find(item => 'g:' + item.id === form.target) : null
  const targets = accounts.filter(item => (group ? group.accountIds : form.accountIds).includes(item.id))
  const has = platform => targets.some(item => item.platform === platform)
  const body = () => ({ brandId, items: chosen.map(file => { const row = rows[file.id]; return { fileId: file.id, fileName: file.name, title: row.title, caption: row.caption || common.caption, hashtags: row.hashtags || common.hashtags, topic: row.topic, formatId: row.formatId ?? common.formatId } }),
    ...(group ? { groupId: group.id } : { accountIds: form.accountIds }), mediaType: form.mediaType, spread: form.spread, startAt: form.startAt, perDay: form.perDay, minutesBetween: form.minutesBetween, staggerMinutes: form.staggerMinutes, ai: form.ai, ad: form.ad, tiktok: { mode: form.tiktokMode, privacy: form.privacy } })
  const look = () => run('plan', async () => setPlan(await request('posts/bulk/plan', body())))
  const create = () => run('create', async () => { const result = await request('posts/bulk/create', { ...body(), name: form.name, key: plan.key }); setPlan(null); setFiles(null); setRows({}); setTick(value => value + 1); setNotice(`예약 ${result.created}건을 만들었습니다. 정한 시간에 하나씩 올라갑니다.`) })
  const cancel = id => run('cancel', async () => { const result = await request('posts/bulk/cancel', { brandId, recordId: id }); setCancelId(null); setTick(value => value + 1); setNotice(`아직 안 올라간 예약 ${result.removed}건을 취소했습니다.`) })
  const fillSheet = () => { const result = applySheet(sheet, files || [], formats); const ids = Object.keys(result.updates)
    setRows(current => Object.fromEntries(Object.entries(current).map(([id, row]) => [id, result.updates[id] ? { ...row, ...result.updates[id], on: true } : row]))); setPlan(null)
    setSheetNote([`${ids.length}개 영상의 문구를 채웠습니다.`, result.missing.length && `폴더에 없는 파일: ${result.missing.slice(0, 5).join(', ')}${result.missing.length > 5 ? ` 외 ${result.missing.length - 5}개` : ''}`, result.unknownFormats.length && `없는 틀: ${result.unknownFormats.join(', ')}`].filter(Boolean).join(' ')); if (ids.length) setSheet(null) }

  if (!data) return <section className="op" aria-label="대량 올리기">{error ? <p role="alert" className="iw-alert">{error}</p> : <div className="iw-empty"><p>불러오는 중…</p></div>}</section>
  const ready = accounts.filter(item => !item.problem), able = canWrite && data.createEnabled
  const canPlan = chosen.length > 0 && chosen.length <= 100 && targets.length > 0 && form.startAt && form.ad && chosen.every(file => rows[file.id].title.trim())
  return <section className="op obu" aria-label="대량 올리기">
    <div className="oi-toolbar"><h3>대량 올리기</h3></div>
    <p className="iw-context">완성된 영상을 Google Drive 폴더에 넣어 두면 한 번에 최대 100개까지 채널과 시간을 나눠 예약합니다. 마지막에 전체 계획을 보고 확인해야 예약이 만들어집니다.</p>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}{onPosts && <button type="button" className="iw-button" onClick={onPosts}>예약 목록 보기</button>}</p>}
    {!able && <p className="iw-context" role="status">{canWrite ? '이 제작 브랜드 연결은 조회 전용입니다. 「제작 브랜드 연결」에서 "예약 만들기·수정"을 허용해 다시 연결해주세요.' : '올리기 권한이 없는 계정입니다.'}</p>}

    <section className="wc-card op-new" aria-label="채널"><div className="wc-card-head"><h2>1. 올릴 채널</h2><span className="oi-spacer"/><button type="button" className="iw-button" onClick={onAccounts}>채널 연결하기</button></div>
      <div className="op-pad obu-stack">
        {!data.driveConnected && <p className="iw-alert" role="status">Google Drive가 연결되지 않았습니다. 영상 파일을 읽으려면 「채널 연결하기」에서 Drive를 연결해주세요.</p>}
        {!accounts.length ? <p className="iw-context">연결된 YouTube·Instagram·TikTok·Facebook 계정이 없습니다. 「채널 연결하기」에서 계정마다 한 번씩 로그인하면 됩니다.</p> : <>
          {data.groups.length > 0 && <label className="obu-inline">고르는 방법 <select value={form.target} onChange={event => change({ target: event.target.value })}><option value="pick">채널을 하나씩 고르기</option>{data.groups.map(item => <option key={item.id} value={'g:' + item.id}>그룹: {item.name}</option>)}</select></label>}
          <ul className="obu-accounts">{accounts.map(item => <li key={item.id}><label><input type="checkbox" disabled={Boolean(group) || Boolean(item.problem)} checked={targets.includes(item)} onChange={() => change({ accountIds: form.accountIds.includes(item.id) ? form.accountIds.filter(id => id !== item.id) : [...form.accountIds, item.id] })}/><span><strong>{item.name}</strong><small>{PLATFORM[item.platform]}</small></span></label>{item.problem ? <small className="op-warn">{item.problem}</small> : <span className="wc-chip wc-chip-ok">올릴 수 있음</span>}</li>)}</ul></>}
      </div></section>

    {able && data.driveConnected && ready.length > 0 && <>
      <section className="wc-card op-new" aria-label="영상"><div className="wc-card-head"><h2>2. 영상과 문구</h2>{files && <span className="wc-chip wc-chip-info">{chosen.length}개 선택</span>}</div>
        <div className="op-pad obu-stack">
          <div className="obu-folder"><label>Drive 폴더 주소<input value={folder.link} placeholder="https://drive.google.com/drive/folders/…" onChange={event => setFolder({ ...folder, link: event.target.value })}/></label>
            {!folder.link.trim() && <FolderPicker brandId={brandId} request={request} value={folder.id} name={folder.name} title="또는 폴더를 직접 고르기" emptyText="고르지 않으면 최근 영상 전체를 봅니다" onPick={item => setFolder({ ...folder, ...item })}/>}
            <div><button type="button" className="iw-button iw-primary" disabled={Boolean(busy)} onClick={load}>{busy === 'files' ? '불러오는 중…' : files ? '다시 불러오기' : '영상 불러오기'}</button></div></div>
          {files && !files.length && <p className="iw-context" role="status">이 폴더에 영상이 없습니다.</p>}
          {files?.length > 0 && <>
            <fieldset className="obu-common"><legend>모든 영상에 똑같이 (비워 둔 칸에만 들어갑니다)</legend>
              <label>설명<textarea rows={3} maxLength={5000} value={common.caption} onChange={event => { setCommon({ ...common, caption: event.target.value }); setPlan(null) }}/></label>
              <label>해시태그<input maxLength={2000} placeholder="#집밥 #자취요리" value={common.hashtags} onChange={event => { setCommon({ ...common, hashtags: event.target.value }); setPlan(null) }}/></label>
              <label>영상 틀<FormatSelect formats={formats} value={common.formatId} onChange={formatId => { setCommon({ ...common, formatId }); setPlan(null) }}/></label></fieldset>
            <div className="iw-actions obu-left"><button type="button" className="iw-button" aria-expanded={sheet !== null} onClick={() => { setSheet(sheet === null ? '' : null); setSheetNote('') }}>{sheet === null ? '시트에서 붙여넣기' : '붙여넣기 닫기'}</button><button type="button" className="iw-button" onClick={() => { const all = files.slice(0, 100).every(file => rows[file.id].on); setRows(Object.fromEntries(files.map((file, index) => [file.id, { ...rows[file.id], on: !all && index < 100 }]))); setPlan(null) }}>{files.slice(0, 100).every(file => rows[file.id].on) ? '모두 해제' : '모두 선택'}</button></div>
            {sheet !== null && <div className="obu-sheet"><label>구글 시트에서 <b>파일명 · 제목 · 설명 · 해시태그 · 틀 · 상황</b> 열을 복사해 붙여넣으세요<textarea rows={5} value={sheet} onChange={event => setSheet(event.target.value)}/></label><button type="button" className="iw-button iw-primary" disabled={!sheet.trim()} onClick={fillSheet}>문구 채우기</button></div>}
            {sheetNote && <p role="status" className="iw-notice">{sheetNote}</p>}
            {chosen.length > 100 && <p role="alert" className="iw-alert">한 번에 100개까지입니다. {chosen.length - 100}개를 빼주세요.</p>}
            <div className="iw-table-wrap obu-files"><table><thead><tr><th><span className="visually-hidden">선택</span></th><th>파일</th><th>제목</th><th>설명 (이 영상만 다르게)</th><th>해시태그</th><th>틀</th><th>상황</th></tr></thead><tbody>
              {files.map(file => { const row = rows[file.id]; return <tr key={file.id} className={row.on ? '' : 'obu-off'}><td><input type="checkbox" aria-label={`${file.name} 올리기`} checked={row.on} onChange={() => edit(file.id, { on: !row.on })}/></td>
                <td><span className="obu-name">{file.name}</span><small>{[file.seconds != null && `${file.seconds}초`, file.vertical === false && '가로 영상', file.used > 0 && '이미 예약했거나 올림'].filter(Boolean).join(' · ')}</small></td>
                {row.on ? <><td><input aria-label={`${file.name} 제목`} maxLength={300} value={row.title} onChange={event => edit(file.id, { title: event.target.value })}/></td>
                  <td><textarea aria-label={`${file.name} 설명`} rows={2} maxLength={5000} value={row.caption} onChange={event => edit(file.id, { caption: event.target.value })}/></td>
                  <td><input aria-label={`${file.name} 해시태그`} maxLength={2000} value={row.hashtags} onChange={event => edit(file.id, { hashtags: event.target.value })}/></td>
                  <td><FormatSelect formats={formats} value={row.formatId} none={common.formatId ? '위와 같이' : '틀 없음'} label={`${file.name} 틀`} onChange={formatId => edit(file.id, { formatId })}/></td>
                  <td><input aria-label={`${file.name} 상황`} maxLength={200} value={row.topic} onChange={event => edit(file.id, { topic: event.target.value })}/></td></> : <td colSpan={5}>올리지 않음</td>}</tr> })}
            </tbody></table></div>
            {more && <p className="iw-context">폴더의 앞 300개까지만 보입니다. 폴더를 나누면 모두 볼 수 있습니다.</p>}</>}
        </div></section>

      {chosen.length > 0 && <section className="wc-card op-new" aria-label="일정"><div className="wc-card-head"><h2>3. 올리는 방법</h2></div>
        <form className="op-editor op-pad" onSubmit={event => { event.preventDefault(); look() }}>
          <label>영상 종류<select value={form.mediaType} onChange={event => change({ mediaType: event.target.value })}><option value="short">세로 숏폼</option><option value="video">가로 영상</option></select></label>
          <label>같은 플랫폼에 채널이 여러 개일 때<select value={form.spread} onChange={event => change({ spread: event.target.value })}><option value="split">채널마다 다른 영상으로 나누기 (추천)</option><option value="all">모든 채널에 같은 영상 올리기</option></select></label>
          <label>첫 영상이 올라갈 시간 (한국 시간)<input type="datetime-local" required min={data.now} value={form.startAt} onChange={event => change({ startAt: event.target.value })}/></label>
          <label>채널마다 하루 몇 개<input type="number" min={1} max={20} value={form.perDay} onChange={whole('perDay', 1)}/></label>
          {form.perDay > 1 && <label>같은 채널의 영상 사이 간격 (분)<input type="number" min={10} max={1440} value={form.minutesBetween} onChange={whole('minutesBetween', 10)}/></label>}
          {targets.length > 1 && <label>채널 사이 간격 (분)<input type="number" min={0} max={720} value={form.staggerMinutes} onChange={whole('staggerMinutes', 0)}/></label>}
          <label>광고 표시<select value={form.ad} required onChange={event => change({ ad: event.target.value })}><option value="">골라주세요</option><option value="none">광고 아님</option><option value="own">우리 브랜드·제품 홍보</option><option value="paid">협찬·제휴 (돈이나 제품을 받음)</option></select><small>TikTok 직접 게시는 둘 다, YouTube는 협찬·제휴일 때 표시가 켜집니다. Instagram·Facebook과 TikTok 임시 보관함은 직접 표시해야 합니다.</small></label>
          {has('tiktok') && <label>TikTok<select value={form.tiktokMode} onChange={event => change({ tiktokMode: event.target.value })}><option value="draft">임시 보관함으로 보내기</option><option value="direct">바로 게시</option></select></label>}
          {has('tiktok') && form.tiktokMode === 'direct' && <label>TikTok 공개 범위<select value={form.privacy} onChange={event => change({ privacy: event.target.value })}>{PRIVACY.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>}
          <label className="oa-check"><input type="checkbox" checked={form.ai} onChange={event => change({ ai: event.target.checked })}/>AI로 만든 사실적인 장면이나 목소리가 들어 있음</label>
          <label>묶음 이름<input value={form.name} maxLength={100} placeholder="예: 1월 2주차" onChange={event => setForm({ ...form, name: event.target.value })}/></label>
          <div className="iw-actions"><button type="submit" className={plan ? 'iw-button' : 'iw-button iw-primary'} disabled={Boolean(busy) || !canPlan}>{busy === 'plan' ? '계획 짜는 중…' : plan ? '계획 다시 보기' : '계획 보기'}</button></div>
          {!canPlan && <p className="iw-context">{!targets.length ? '올릴 채널을 골라주세요.' : chosen.some(file => !rows[file.id].title.trim()) ? '제목이 빈 영상이 있습니다.' : !form.ad ? '광고 표시를 골라주세요.' : ''}</p>}
        </form></section>}

      {plan && <section className="wc-card op-new" aria-label="계획 확인"><div className="wc-card-head"><h2>4. 계획 확인</h2><span className="wc-chip wc-chip-info">예약 {plan.posts.length}건</span>{plan.refused.length > 0 && <span className="wc-chip wc-chip-warn">빠지는 것 {plan.refused.length}건</span>}</div>
        <div className="op-pad obu-stack">
          {plan.warnings.map((text, index) => <p key={index} className="wc-callout"><TriangleAlert size={16} aria-hidden="true"/><span>{text}</span></p>)}
          {plan.days.length > 0 && <p className="iw-context">{plan.days[0].date}부터 {plan.days.at(-1).date}까지 {plan.days.length}일 동안, 하루 최대 {Math.max(...plan.days.map(day => day.count))}건이 올라갑니다.</p>}
          {plan.refused.length > 0 && <details open={plan.refused.length <= 5}><summary>빠지는 것과 이유</summary><ul className="obu-refused">{plan.refused.map((item, index) => <li key={index}><strong>{item.title || item.fileName || item.accountName}</strong><small>{item.accountName} ({PLATFORM[item.platform]}) · {item.reason}</small></li>)}</ul></details>}
          {plan.posts.length > 0 && <div className="iw-table-wrap obu-plan"><table><thead><tr><th>올라가는 시간</th><th>채널</th><th>영상</th></tr></thead><tbody>{plan.posts.map((item, index) => <tr key={index}><td>{clock(item.scheduledAt)}</td><td>{item.accountName}<small>{PLATFORM[item.platform]}</small></td><td>{item.title}<small>{item.fileName}</small>{item.notes.map((note, i) => <small key={i} className="op-warn">{note}</small>)}</td></tr>)}</tbody></table></div>}
          <div className="iw-actions"><span className="iw-context">확인하면 예약이 만들어지고, 정한 시간에 실제 채널에 올라갑니다.</span><button type="button" className="iw-button iw-primary" disabled={Boolean(busy) || !plan.posts.length} onClick={create}>{busy === 'create' ? '예약 만드는 중…' : `이대로 ${plan.posts.length}건 예약하기`}</button></div>
        </div></section>}
    </>}

    {data.records.length > 0 && <section className="wc-card op-new" aria-label="대량 예약 기록"><div className="wc-card-head"><h2>올린 묶음</h2></div><div className="iw-table-wrap"><table><thead><tr><th>묶음</th><th>기간</th><th>진행</th><th><span className="visually-hidden">취소</span></th></tr></thead><tbody>
      {data.records.map(item => <tr key={item.id}><td><strong>{item.title}</strong><small>예약 {item.total}건</small></td><td>{item.first ? `${clock(item.first)} ~ ${clock(item.last)}` : '미확인'}</td><td>{[`완료 ${item.done}`, `대기 ${item.waiting}`, item.publishing > 0 && `올리는 중 ${item.publishing}`, item.failed > 0 && `실패 ${item.failed}`].filter(Boolean).join(' · ')}</td>
        <td>{able && item.waiting + item.failed > 0 && (cancelId === item.id ? <span className="op-confirm" role="group" aria-label="묶음 취소 확인">아직 안 올라간 {item.waiting + item.failed}건을 지웁니다. 되돌릴 수 없습니다.<button type="button" className="iw-button op-danger" disabled={Boolean(busy)} onClick={() => cancel(item.id)}>{busy === 'cancel' ? '취소 중…' : '예약 지우기'}</button><button type="button" className="iw-button" onClick={() => setCancelId(null)}>그만두기</button></span> : <button type="button" className="iw-button" onClick={() => setCancelId(item.id)}>남은 예약 취소</button>)}</td></tr>)}
    </tbody></table></div></section>}
  </section>
}
