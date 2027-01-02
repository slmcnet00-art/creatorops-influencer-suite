import { useEffect, useState } from 'react'

const blank = () => ({ id: null, name: '', summary: '', length: '', rules: '', steps: [{ label: '첫마디', line: '' }, { label: '마무리', line: '' }] })

export function FormatSelect({ formats, value, onChange, label = '영상 틀', none = '틀 없음', ...rest }) {
  return <select aria-label={label} value={value ?? ''} onChange={event => onChange(event.target.value ? Number(event.target.value) : null)} {...rest}><option value="">{none}</option>{formats.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
}

// Saved scene orders ("1분미만", "원가 파헤치기"). Edited here, then picked in batch production and bulk upload.
export function OwnedFormats({ brandId, canWrite, request }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [notice, setNotice] = useState(''), [form, setForm] = useState(null), [busy, setBusy] = useState(false), [openId, setOpenId] = useState(null), [dropId, setDropId] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    request(`formats?brandId=${encodeURIComponent(brandId)}`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setData(result); setError('') } })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request])
  const send = async (body, message) => { if (busy) return; setBusy(true); setError(''); setNotice('')
    try { setData(await request('formats', { brandId, ...body })); setForm(null); setDropId(null); setNotice(message) } catch (e) { setError(e.message) } finally { setBusy(false) } }
  const save = event => { event.preventDefault(); const { id, ...fields } = form; send({ ...fields, ...(id ? { formatId: id } : {}) }, '틀을 저장했습니다.') }
  const setStep = (index, key, value) => setForm({ ...form, steps: form.steps.map((row, i) => i === index ? { ...row, [key]: value } : row) })
  const move = (index, by) => { const steps = [...form.steps]; [steps[index], steps[index + by]] = [steps[index + by], steps[index]]; setForm({ ...form, steps }) }
  const open = (item, copy) => { setForm({ id: copy ? null : item.id, name: copy ? `${item.name} 복사본`.slice(0, 80) : item.name, summary: item.summary, length: item.length, rules: item.rules, steps: item.steps }); setNotice(''); setError('') }
  const left = (data?.presets || []).filter(item => !item.added)
  return <section className="op" aria-label="영상 틀">
    <div className="oi-toolbar"><h3>영상 틀 {data ? `${data.formats.length}개` : ''}</h3><span className="oi-spacer"/>{canWrite && data && !form && <button type="button" className="iw-button iw-primary" onClick={() => { setForm(blank()); setNotice('') }}>새 틀</button>}</div>
    <p className="iw-context">장면 순서와 멘트를 틀로 저장해 두고 「대량 제작」과 「대량 올리기」에서 골라 씁니다. 어떤 틀이 잘됐는지는 「성과표」에서 비교합니다.</p>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}</p>}
    {form && <section className="wc-card op-new" aria-label={form.id ? '틀 수정' : '새 틀'}>
      <div className="wc-card-head"><h2>{form.id ? '틀 수정' : '새 틀'}</h2><span className="oi-spacer"/><button type="button" className="iw-button" onClick={() => setForm(null)}>닫기</button></div>
      <form className="op-pad ob-form" onSubmit={save}>
        <label>틀 이름<input value={form.name} maxLength={80} required onChange={event => setForm({ ...form, name: event.target.value })}/></label>
        <label>한 줄 설명<input value={form.summary} maxLength={500} onChange={event => setForm({ ...form, summary: event.target.value })}/></label>
        <label>길이<input value={form.length} maxLength={60} placeholder="예: 24~34초" onChange={event => setForm({ ...form, length: event.target.value })}/></label>
        <ol className="of-steps">{form.steps.map((row, index) => <li key={index}>
          <input aria-label={`${index + 1}번 순서 이름`} value={row.label} maxLength={60} required placeholder="순서 이름" onChange={event => setStep(index, 'label', event.target.value)}/>
          <textarea aria-label={`${index + 1}번 멘트`} rows={2} value={row.line} maxLength={500} placeholder="멘트나 장면. 편마다 바뀌는 곳은 [ ]로" onChange={event => setStep(index, 'line', event.target.value)}/>
          <span className="iw-actions"><button type="button" className="iw-button" aria-label={`${index + 1}번 위로`} disabled={!index} onClick={() => move(index, -1)}>↑</button><button type="button" className="iw-button" aria-label={`${index + 1}번 아래로`} disabled={index === form.steps.length - 1} onClick={() => move(index, 1)}>↓</button><button type="button" className="iw-button" aria-label={`${index + 1}번 빼기`} disabled={form.steps.length === 1} onClick={() => setForm({ ...form, steps: form.steps.filter((_, i) => i !== index) })}>빼기</button></span></li>)}</ol>
        <div><button type="button" className="iw-button" disabled={form.steps.length >= 20} onClick={() => setForm({ ...form, steps: [...form.steps, { label: '', line: '' }] })}>순서 추가</button></div>
        <label>지킬 것<textarea rows={4} value={form.rules} maxLength={2000} placeholder="한 줄에 하나씩" onChange={event => setForm({ ...form, rules: event.target.value })}/></label>
        <div className="iw-actions"><button type="submit" className="iw-button iw-primary" disabled={busy || !form.name.trim() || form.steps.some(row => !row.label.trim())}>{busy ? '저장 중…' : '틀 저장'}</button></div>
      </form></section>}
    {canWrite && !form && left.length > 0 && <section className="wc-card op-new" aria-label="기본 틀"><div className="wc-card-head"><h2>기본 틀 불러오기</h2><span className="oi-spacer"/>{left.length > 1 && <button type="button" className="iw-button" disabled={busy} onClick={() => send({ presets: left.map(item => item.key) }, '기본 틀을 모두 불러왔습니다. 브랜드에 맞게 고쳐 쓰세요.')}>모두 불러오기</button>}</div>
      <ul className="of-presets">{left.map(item => <li key={item.key}><div><strong>{item.name}</strong><small>{item.summary}</small></div><button type="button" className="iw-button" disabled={busy} onClick={() => send({ presets: [item.key] }, `「${item.name}」 틀을 불러왔습니다.`)}>불러오기</button></li>)}</ul></section>}
    {data && <ul className="of-list">{data.formats.map(item => { const shown = openId === item.id; return <li key={item.id} className="wc-card">
      <div className="of-head"><div><strong>{item.name}</strong><small>{[item.length, `${item.steps.length}단계`].filter(Boolean).join(' · ')}</small>{item.summary && <p>{item.summary}</p>}</div>
        <span className="iw-actions"><button type="button" className="iw-button" aria-expanded={shown} onClick={() => setOpenId(shown ? null : item.id)}>{shown ? '접기' : '순서 보기'}</button>{canWrite && <><button type="button" className="iw-button" onClick={() => open(item)}>수정</button><button type="button" className="iw-button" onClick={() => open(item, true)}>복사</button><button type="button" className="iw-button" onClick={() => setDropId(item.id)}>삭제</button></>}</span></div>
      {dropId === item.id && <div className="op-confirm" role="group" aria-label="틀 삭제 확인">목록에서 뺍니다. 이 틀로 만든 영상은 성과표에 그대로 남습니다.<button type="button" className="iw-button op-danger" disabled={busy} onClick={() => send({ formatId: item.id, archive: true }, '틀을 목록에서 뺐습니다.')}>삭제</button><button type="button" className="iw-button" onClick={() => setDropId(null)}>그만두기</button></div>}
      {shown && <><ol className="of-read">{item.steps.map((row, index) => <li key={index}><strong>{row.label}</strong><span>{row.line}</span></li>)}</ol>{item.rules && <div className="of-rules"><strong>지킬 것</strong><ul>{item.rules.split('\n').filter(Boolean).map((line, index) => <li key={index}>{line}</li>)}</ul></div>}</>}
    </li> })}</ul>}
    {!data && !error && <div className="iw-empty"><p>불러오는 중…</p></div>}
    {data && !data.formats.length && !form && <div className="iw-empty"><h3>저장한 틀이 없습니다</h3><p>위의 기본 틀을 불러오거나 새로 만들어 시작하세요.</p></div>}
  </section>
}
