import { useEffect, useState } from 'react'

const STATUS = { queued: ['type', '대기'], processing: ['info', '만드는 중'], completed: ['ok', '완료'], failed: ['danger', '실패'] }
const cost = value => value == null ? '미확인' : String(value)

// Image, video and voice files rendered for one draft by an outside engine. Each job can cost money,
// so starting one asks once more.
export function GenerationJobs({ itemId, brandId, canWrite, request }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [tick, setTick] = useState(0)
  const [form, setForm] = useState({ contentType: 'image', prompt: '', count: 1 }), [busy, setBusy] = useState(''), [confirming, setConfirming] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    request(`generation?brandId=${encodeURIComponent(brandId)}&itemId=${itemId}`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result) })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, itemId, request, tick])
  const run = async (label, operation) => { if (busy) return; setBusy(label); setError(''); try { const result = await operation(); setData(current => ({ ...current, jobs: result.jobs })); setConfirming(false) } catch (e) { setError(e.message) } finally { setBusy('') } }
  const start = () => run('start', () => request('generation', { brandId, itemId, ...form, prompt: form.prompt.trim() }))
  const retry = id => run('retry' + id, () => request('generation/retry', { brandId, jobId: id }))
  if (!data) return <p className="iw-context" role={error ? 'alert' : undefined}>{error || '파일 생성 내역을 불러오는 중…'}</p>
  const engine = data.engines[form.contentType], waiting = data.jobs.some(job => ['queued', 'processing'].includes(job.status))
  return <section className="og" aria-label="파일 생성">
    <h4>이미지·영상·음성 파일 생성</h4>
    {data.jobs.length ? <table className="ob-rows"><thead><tr><th>유형</th><th>상태</th><th>엔진</th><th>비용</th><th>결과</th></tr></thead><tbody>
      {data.jobs.map(job => { const [tone, label] = STATUS[job.status] || ['type', job.status]; return <tr key={job.id}><td>{data.engines[job.contentType]?.name || job.contentType}</td><td><span className={`wc-chip wc-chip-${tone}`}>{label}</span>{job.error && <small>{job.error}</small>}</td><td>{job.provider}</td><td>{cost(job.actualCost ?? job.estimatedCost)}</td>
        <td>{job.outputUrl ? <a href={job.outputUrl} target="_blank" rel="noreferrer">파일 열기</a> : job.hasOutput ? 'ContentFlow에 저장됨' : job.status === 'failed' && canWrite && data.generateEnabled ? <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => retry(job.id)}>{busy === 'retry' + job.id ? '다시 시도 중…' : '다시 시도'}</button> : '-'}</td></tr> })}
    </tbody></table> : <p className="iw-context">아직 만든 파일이 없습니다.</p>}
    {waiting && <p className="iw-context" role="status">만드는 중인 작업이 있습니다. 몇 분 걸릴 수 있습니다. <button type="button" className="iw-button" onClick={() => setTick(value => value + 1)}>상태 새로고침</button></p>}
    {error && <p role="alert" className="iw-alert">{error}</p>}
    {!canWrite ? null : !data.generateEnabled ? <p className="iw-context" role="status">이 연결은 초안 생성을 허용하지 않아 여기서 파일을 만들 수 없습니다.</p> : <div className="op-editor">
      <label>유형<select value={form.contentType} onChange={event => { setForm({ ...form, contentType: event.target.value }); setConfirming(false) }}>{Object.entries(data.engines).map(([id, item]) => <option key={id} value={id}>{item.name}</option>)}</select></label>
      <label>개수<select value={form.count} onChange={event => setForm({ ...form, count: Number(event.target.value) })}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}개</option>)}</select></label>
      <label>제작 지시<textarea rows={3} value={form.prompt} maxLength={4000} placeholder="어떤 장면·목소리·분위기로 만들지 적어주세요" onChange={event => { setForm({ ...form, prompt: event.target.value }); setConfirming(false) }}/></label>
      {!engine.ready ? <p className="iw-context" role="status">{engine.reason}</p> : !confirming ? <div className="iw-actions"><button type="button" className="iw-button iw-primary" disabled={Boolean(busy) || !form.prompt.trim()} onClick={() => setConfirming(true)}>파일 만들기</button></div>
        : <span className="op-confirm" role="group" aria-label="파일 생성 확인">{engine.label}로 {engine.name} {form.count}개를 만듭니다. 엔진 사용 요금이 발생할 수 있습니다.<button type="button" className="iw-button iw-primary" disabled={Boolean(busy)} onClick={start}>{busy === 'start' ? '요청 중…' : '만들기'}</button><button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setConfirming(false)}>그만두기</button></span>}
    </div>}
  </section>
}
