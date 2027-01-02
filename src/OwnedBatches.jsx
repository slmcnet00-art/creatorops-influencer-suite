import { useEffect, useState } from 'react'
import { GenerationJobs } from './OwnedGeneration.jsx'
import { FormatSelect } from './OwnedFormats.jsx'
import { useFormats } from './useFormats.js'
import { BatchLocalize, BatchSchedule } from './OwnedBatchExtras.jsx'

const TYPE = { shortform: '숏폼', image: '이미지·카드뉴스', article: '글' }
const LEVEL = { green: ['ok', '발행 가능'], yellow: ['warn', '확인 필요'], red: ['danger', '보류'], pending: ['type', '검수 전'] }
const ITEM = { draft_planned: ['type', '계획됨'], draft_approved: ['ok', '승인'], draft_hold: ['warn', '보류'] }
const blank = () => ({ type: 'shortform', subject: '', goal: '', schedule: '', instructions: '', formatId: null })
const counts = batch => Object.entries(batch.typeCounts).map(([key, value]) => `${TYPE[key] || key} ${value}`).join(' · ') || '미확인'

function Detail({ id, brandId, canWrite, request, onChanged }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [openRow, setOpenRow] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    request(`batches/item?brandId=${encodeURIComponent(brandId)}&batchId=${id}`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result) })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, id, request])
  const [notice, setNotice] = useState('')
  const review = async (row, action) => { if (busy) return; setBusy(true); setError(''); setNotice('')
    try { const result = await request('batches/review', { brandId, batchId: id, itemIds: [row.id], action }); setData(result); setNotice(result.blocked.length ? result.blocked[0].reason : action === 'approve' ? '승인했습니다. 아래에서 승인한 항목을 예약으로 넘길 수 있습니다.' : action === 'hold' ? '보류했습니다.' : '초안을 다시 만들었습니다.') } catch (e) { setError(e.message) } finally { setBusy(false) } }
  const generate = async () => { if (busy) return; setBusy(true); setError(''); try { setData(await request('batches/generate', { brandId, batchId: id })); onChanged() } catch (e) { setError(e.message) } finally { setBusy(false) } }
  if (!data) return <p className="iw-context" role={error ? 'alert' : undefined}>{error || '불러오는 중…'}</p>
  const made = data.rows.some(row => row.content)
  return <div>
    <table className="ob-rows"><thead><tr><th>#</th><th>유형</th><th>소재</th><th>예약 슬롯</th><th>검수</th><th>검토</th><th><span className="visually-hidden">열기</span></th></tr></thead><tbody>
      {data.rows.map(row => { const [tone, label] = LEVEL[row.guardianLevel] || ['type', row.guardianLevel]; const open = openRow === row.id; const [itemTone, itemLabel] = ITEM[row.status] || ['type', row.content ? '검토 대기' : '계획됨']; return [
        <tr key={row.id}><td>{row.index ?? '-'}</td><td>{TYPE[row.contentType] || row.contentType}</td><td>{row.subject || row.title}</td><td>{row.schedule || '미정'}</td><td><span className={`wc-chip wc-chip-${tone}`}>{label}</span></td><td><span className={`wc-chip wc-chip-${itemTone}`}>{itemLabel}</span></td>
          <td>{row.content ? <button type="button" className="iw-button" aria-expanded={open} onClick={() => setOpenRow(open ? null : row.id)}>{open ? '닫기' : '초안 보기'}</button> : '초안 없음'}</td></tr>,
        open && <tr key={row.id + ':c'}><td colSpan={7}><div className="ob-draft"><strong>{row.title}</strong><p>{row.content}</p>{row.hashtags && <small>{row.hashtags}</small>}
          {row.guardianSummary && <small>검수: {row.guardianSummary}{row.guardianFindings.length ? ' — ' + row.guardianFindings.join(' / ') : ''}</small>}
          {canWrite && <div className="iw-actions"><button type="button" className="iw-button iw-primary" disabled={busy || row.status === 'draft_approved'} onClick={() => review(row, 'approve')}>승인</button><button type="button" className="iw-button" disabled={busy || row.status === 'draft_hold'} onClick={() => review(row, 'hold')}>보류</button>{data.generateEnabled && <button type="button" className="iw-button" disabled={busy} onClick={() => review(row, 'regenerate')}>이 항목만 다시 만들기</button>}</div>}
          <GenerationJobs itemId={row.id} brandId={brandId} canWrite={canWrite} request={request}/>
          <BatchLocalize row={row} batchId={id} brandId={brandId} canWrite={canWrite} request={request}/></div></td></tr>,
      ] })}
    </tbody></table>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}</p>}
    {canWrite && (data.generateEnabled ? <div className="iw-actions"><button type="button" className="iw-button iw-primary" disabled={busy} onClick={generate}>{busy ? '초안 만드는 중…' : made ? '초안 다시 만들기' : '전체 초안 만들기'}</button></div>
      : <p className="iw-context" role="status">이 연결은 초안 생성을 허용하지 않아 여기서 초안을 만들 수 없습니다.</p>)}
    {made && <BatchSchedule data={data} brandId={brandId} canWrite={canWrite} request={request} onDone={next => setData(current => ({ ...current, batch: next.batch, rows: next.rows }))}/>}
    <p className="iw-context">초안을 만들거나 승인하는 것만으로는 예약되거나 발행되지 않습니다.</p>
  </div>
}

// Batch production: plan several pieces at once, then fill each with a draft and its check.
export function OwnedBatches({ brandId, canWrite, request }) {
  const formats = useFormats(brandId, request)
  const [data, setData] = useState(null), [error, setError] = useState(''), [tick, setTick] = useState(0), [openId, setOpenId] = useState(null), [notice, setNotice] = useState('')
  const [form, setForm] = useState(null), [busy, setBusy] = useState(false), [saveError, setSaveError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    request(`batches?brandId=${encodeURIComponent(brandId)}`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setData(result); setError('') } })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request, tick])
  const setRow = (index, key) => event => setForm({ ...form, rows: form.rows.map((row, i) => i === index ? { ...row, [key]: event.target.value } : row) })
  const save = async event => { event.preventDefault(); if (busy) return; setBusy(true); setSaveError('')
    try { const result = await request('batches', { brandId, title: form.title, rows: form.rows.map(({ formatId, ...row }) => row.type === 'shortform' && formatId ? { ...row, formatId } : row) }); setForm(null); setNotice('배치를 저장했습니다.'); setOpenId(result.batch.id); setTick(value => value + 1) } catch (e) { setSaveError(e.message) } finally { setBusy(false) } }
  return <section className="op" aria-label="대량 제작">
    <div className="oi-toolbar"><h3>대량 제작 {data ? `${data.batches.length}건` : ''}</h3><span className="oi-spacer"/>
      {canWrite && !form && data && <button type="button" className="iw-button iw-primary" onClick={() => { setForm({ title: '', rows: [blank()] }); setNotice(''); setSaveError('') }}>새 배치</button>}</div>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}</p>}
    {form && <section className="wc-card op-new" aria-label="새 배치">
      <div className="wc-card-head"><h2>새 배치</h2><span className="oi-spacer"/><button type="button" className="iw-button" onClick={() => setForm(null)}>닫기</button></div>
      <form className="op-pad ob-form" onSubmit={save}>
        <label>배치 이름<input value={form.title} maxLength={200} placeholder="예: 1월 1주차" onChange={event => setForm({ ...form, title: event.target.value })}/></label>
        {form.rows.map((row, index) => <fieldset key={index} className="ob-row"><legend>항목 {index + 1}</legend>
          <label>유형<select value={row.type} onChange={setRow(index, 'type')}>{Object.entries(TYPE).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label>소재<input value={row.subject} maxLength={200} required onChange={setRow(index, 'subject')}/></label>
          <label>목표<input value={row.goal} maxLength={300} onChange={setRow(index, 'goal')}/></label>
          <label>예약 슬롯<input value={row.schedule} maxLength={100} placeholder="예: 월 09:00" onChange={setRow(index, 'schedule')}/></label>
          {row.type === 'shortform' && formats.length > 0 && <label>영상 틀<FormatSelect formats={formats} value={row.formatId} onChange={formatId => setForm({ ...form, rows: form.rows.map((item, i) => i === index ? { ...item, formatId } : item) })}/></label>}
          <label className={row.type === 'shortform' && formats.length > 0 ? 'ob-rest' : 'ob-wide'}>제작 지시<input value={row.instructions} maxLength={2000} onChange={setRow(index, 'instructions')}/></label>
          {form.rows.length > 1 && <button type="button" className="iw-button" onClick={() => setForm({ ...form, rows: form.rows.filter((_, i) => i !== index) })}>항목 삭제</button>}</fieldset>)}
        {saveError && <p role="alert" className="iw-alert">{saveError}</p>}
        <div className="iw-actions"><button type="button" className="iw-button" disabled={form.rows.length >= 30} onClick={() => setForm({ ...form, rows: [...form.rows, blank()] })}>항목 추가 ({form.rows.length}/30)</button><button type="submit" className="iw-button iw-primary" disabled={busy || form.rows.some(row => !row.subject.trim())}>{busy ? '저장 중…' : '배치 저장'}</button></div>
      </form></section>}
    <div className="iw-table-wrap"><table><thead><tr><th>배치</th><th>구성</th><th>만든 시각</th><th><span className="visually-hidden">열기</span></th></tr></thead><tbody>
      {(data?.batches || []).map(batch => { const open = openId === batch.id; return [
        <tr key={batch.id}><td><strong>{batch.title}</strong><small>{batch.total == null ? '항목 수 미확인' : `${batch.total}개 항목`}</small></td><td>{counts(batch)}</td><td>{batch.createdAt ? batch.createdAt.replace('T', ' ') : '미확인'}</td>
          <td><button type="button" className="iw-button" aria-expanded={open} onClick={() => { setOpenId(open ? null : batch.id); setNotice('') }}>{open ? '닫기' : '보기'}</button></td></tr>,
        open && <tr key={batch.id + ':d'} className="op-editor-row"><td colSpan={4}><Detail key={batch.id} id={batch.id} brandId={brandId} canWrite={canWrite} request={request} onChanged={() => setNotice('초안을 만들었습니다. 항목별로 열어 확인하세요.')}/></td></tr>,
      ] })}
    </tbody></table>
      {!data && !error && <div className="iw-empty"><p>불러오는 중…</p></div>}
      {data && !data.batches.length && <div className="iw-empty"><h3>저장된 배치가 없습니다</h3><p>여러 콘텐츠를 한 번에 계획하고 초안을 만들 수 있습니다.</p></div>}
    </div>
    {data?.hasMore && <p className="iw-context">최근 50건만 표시합니다.</p>}
  </section>
}
