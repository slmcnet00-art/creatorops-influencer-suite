import { useEffect, useState } from 'react'

const STATUS = { queued: ['type', '대기'], processing: ['info', '만드는 중'], completed: ['ok', '완료'], failed: ['danger', '실패'] }
const CHECKS = { identity: '인물·외형 일관성', speech: '목소리·발음·언어', lip_sync: '입 모양·동작', product: '제품·정보 정확성 (해당 없으면 확인)', visual_clean: 'SNS UI·워터마크 없음', disclosure: '권리·AI·광고 고지 확인' }
const EMPTY = { title: '', script: '', imageUrl: '', productImageUrl: '', backgroundImageUrl: '', voiceSource: 'typecast', voiceId: '', audioUrl: '', audioDurationSeconds: '', durationSeconds: 15, aspectRatio: '9:16', setting: '', delivery: '', productFacts: '', rightsConfirmed: false, revisionNote: '' }
const chip = status => { const [tone, label] = STATUS[status] || ['type', status]; return <span className={`wc-chip wc-chip-${tone}`}>{label}</span> }

function PlanForm({ parent, busy, onSave, onClose }) {
  const [form, setForm] = useState(() => parent ? { ...EMPTY, title: parent.title, script: parent.script, voiceSource: parent.voiceSource || 'typecast', durationSeconds: parent.durationSeconds || 15, aspectRatio: parent.aspectRatio || '9:16', setting: parent.setting, delivery: parent.delivery, productFacts: parent.productFacts } : EMPTY)
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }))
  const field = (key, label, limit, rows) => <label>{label}{rows ? <textarea rows={rows} value={form[key]} maxLength={limit} onChange={event => set(key, event.target.value)}/> : <input value={form[key]} maxLength={limit} onChange={event => set(key, event.target.value)}/>}</label>
  const owned = form.voiceSource === 'owned_audio'
  const ready = form.script.trim() && form.imageUrl.trim() && form.rightsConfirmed && (!owned || (form.audioUrl.trim() && Number(form.audioDurationSeconds) > 0)) && (!parent || form.revisionNote.trim())
  const submit = event => { event.preventDefault(); if (!ready || busy) return
    const { audioDurationSeconds, ...rest } = form
    onSave({ ...rest, durationSeconds: Number(form.durationSeconds), ...(owned ? { audioDurationSeconds: Number(audioDurationSeconds) } : { audioUrl: '' }), ...(parent ? { parentPlanId: parent.id } : {}) }) }
  return <form className="op-editor od-edit" onSubmit={submit} aria-label={parent ? '아바타 제작안 수정본' : '새 아바타 제작안'}>
    {parent && field('revisionNote', '수정 이유 (필수)', 1000, 2)}
    {field('title', '제목', 120)}
    {field('script', '아바타가 말할 원고 (필수)', 2000, 5)}
    {field('imageUrl', '인물 이미지 주소 (필수, https)', 2000)}
    {parent && <p className="iw-context">이미지 주소는 보안상 다시 보여주지 않습니다. 수정본에도 다시 입력해주세요.</p>}
    {field('productImageUrl', '제품 이미지 주소 (선택)', 2000)}
    {field('backgroundImageUrl', '배경 이미지 주소 (선택)', 2000)}
    <label>음성<select value={form.voiceSource} onChange={event => set('voiceSource', event.target.value)}><option value="typecast">성우 음성 새로 만들기</option><option value="owned_audio">보유한 음원 사용</option></select></label>
    {owned ? <>{field('audioUrl', '음원 주소 (필수, https)', 2000)}<label>음원 길이(초)<input type="number" min="1" max="15" step="0.1" value={form.audioDurationSeconds} onChange={event => set('audioDurationSeconds', event.target.value)}/></label></> : field('voiceId', '성우 ID (비우면 기본 성우)', 120)}
    <label>클립 길이<select value={form.durationSeconds} onChange={event => set('durationSeconds', Number(event.target.value))}>{[5, 8, 10, 12, 15].map(n => <option key={n} value={n}>{n}초</option>)}</select></label>
    <label>화면 비율<select value={form.aspectRatio} onChange={event => set('aspectRatio', event.target.value)}>{['9:16', '16:9', '1:1'].map(ratio => <option key={ratio}>{ratio}</option>)}</select></label>
    {field('setting', '장소·분위기', 400, 2)}{field('delivery', '말투·연기', 400, 2)}{field('productFacts', '지켜야 할 제품 정보', 800, 2)}
    <label className="oa-check"><input type="checkbox" checked={form.rightsConfirmed} onChange={event => set('rightsConfirmed', event.target.checked)}/> 인물 이미지와 음성을 광고 콘텐츠에 쓸 권한을 확인했습니다 (필수)</label>
    <p className="iw-context">저장만으로는 요금이 발생하지 않습니다. 음성은 잘라내지 않으므로 원고가 클립 길이보다 길면 영상을 만들 수 없습니다.</p>
    <div className="iw-actions"><button type="submit" className="iw-button iw-primary" disabled={!ready || busy}>{busy ? '저장 중…' : '제작안 저장'}</button><button type="button" className="iw-button" disabled={busy} onClick={onClose}>그만두기</button></div>
  </form>
}

function Review({ job, checks, busy, onSave }) {
  const [values, setValues] = useState(() => Object.fromEntries(checks.map(key => [key, false]))), [notes, setNotes] = useState('')
  const all = checks.every(key => values[key])
  return <div className="op-editor od-edit" role="group" aria-label={`영상 ${job.id} 검수`}>
    {checks.map(key => <label key={key} className="oa-check"><input type="checkbox" checked={values[key]} onChange={event => setValues({ ...values, [key]: event.target.checked })}/> {CHECKS[key] || key}</label>)}
    <label>수정할 내용{all ? ' (선택)' : ' (통과하지 못한 항목이 있으면 필수)'}<textarea rows={2} value={notes} maxLength={1000} onChange={event => setNotes(event.target.value)}/></label>
    <p className="iw-context">6개를 모두 확인하면 검수 통과, 하나라도 비우면 수정 요청으로 기록됩니다. 검수 통과가 발행 승인을 뜻하지는 않습니다.</p>
    <div className="iw-actions"><button type="button" className="iw-button iw-primary" disabled={busy || (!all && !notes.trim())} onClick={() => onSave(values, notes.trim())}>{all ? '검수 통과로 기록' : '수정 요청으로 기록'}</button></div>
  </div>
}

function Plan({ plan, checks, canWrite, canGenerate, busy, act, onRevise }) {
  const [listened, setListened] = useState(false), [confirming, setConfirming] = useState('')
  const voice = plan.voiceJobs[0], video = plan.videoJobs[0], last = plan.reviews[plan.reviews.length - 1]
  const voiceReady = plan.voiceSource === 'owned_audio' || voice?.status === 'completed'
  const confirm = (key, text, run) => confirming === key ? <span className="op-confirm" role="group" aria-label="요금 발생 확인">{text}<button type="button" className="iw-button iw-primary" disabled={busy} onClick={() => { setConfirming(''); run() }}>만들기</button><button type="button" className="iw-button" onClick={() => setConfirming('')}>그만두기</button></span> : null
  return <article className="ob-batch" aria-label={`아바타 제작안 ${plan.title}`}>
    <header><h4>{plan.title || '아바타 영상'} <span className="wc-chip wc-chip-type">{plan.revision}차</span>{last && <span className={`wc-chip wc-chip-${last.status === 'approved' ? 'ok' : 'warn'}`}>{last.status === 'approved' ? '검수 통과' : '수정 요청'}</span>}</h4>
      <p className="iw-context">{plan.durationSeconds ?? '미확인'}초 · {plan.aspectRatio || '미확인'} · {plan.voiceSource === 'owned_audio' ? '보유 음원' : '성우 음성'}{plan.revisionNote ? ` · 수정 이유: ${plan.revisionNote}` : ''}</p></header>
    <p className="oa-script">{plan.script}</p>
    <ol className="oa-steps">
      <li><strong>1. 음성</strong> {plan.voiceSource === 'owned_audio' ? '보유 음원을 사용합니다.' : voice ? <>{chip(voice.status)}{voice.outputUrl && <audio controls preload="none" src={voice.outputUrl} aria-label="음성 미리듣기"/>}{voice.error && <span className="iw-context"> {voice.error}</span>}</> : canWrite && canGenerate ? (confirm('voice', '성우 음성을 만듭니다. 엔진 사용 요금이 발생할 수 있습니다.', () => act('avatars/voice', { planId: plan.id })) || <button type="button" className="iw-button" disabled={busy} onClick={() => setConfirming('voice')}>성우 음성 만들기</button>) : '아직 만들지 않았습니다.'}</li>
      <li><strong>2. 영상</strong> {video ? <>{chip(video.status)}{video.outputUrl && <a href={video.outputUrl} target="_blank" rel="noreferrer">영상 열기</a>}{video.error && <span className="iw-context"> {video.error}</span>}</> : !voiceReady ? '음성이 완성되면 만들 수 있습니다.' : canWrite && canGenerate ? <>
        <label className="oa-check"><input type="checkbox" checked={listened} onChange={event => setListened(event.target.checked)}/> 음성을 듣고 발음과 길이를 확인했습니다</label>
        {confirm('video', '이 음성으로 아바타 영상을 만듭니다. 엔진 사용 요금이 발생하며 다시 만들려면 수정본이 필요합니다.', () => act('avatars/video', { planId: plan.id, voiceApproved: true, ...(voice ? { voiceJobId: voice.id } : {}) })) || <button type="button" className="iw-button" disabled={busy || !listened} onClick={() => setConfirming('video')}>영상 만들기</button>}</> : '아직 만들지 않았습니다.'}</li>
      <li><strong>3. 검수</strong> {plan.reviews.length ? <ul className="oa-reviews">{plan.reviews.map((review, index) => <li key={index}>{review.status === 'approved' ? '검수 통과' : '수정 요청'}{review.notes ? ` — ${review.notes}` : ''}{review.status !== 'approved' ? ` (미통과: ${checks.filter(key => !review.checks[key]).map(key => CHECKS[key] || key).join(', ')})` : ''}</li>)}</ul> : video?.status === 'completed' ? '' : '영상이 완성되면 검수합니다.'}
        {canWrite && video?.status === 'completed' && last?.status !== 'approved' && <Review key={plan.reviews.length} job={video} checks={checks} busy={busy} onSave={(values, notes) => act('avatars/review', { jobId: video.id, checks: values, notes })}/>}</li>
    </ol>
    {canWrite && video && <div className="iw-actions"><button type="button" className="iw-button" onClick={() => onRevise(plan)}>수정본 만들기</button></div>}
  </article>
}

// Avatar video production. The gates are ContentFlow's own: rights confirmed, voice listened to, six-point review.
export function OwnedAvatars({ brandId, canWrite, request }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [form, setForm] = useState(null), [tick, setTick] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    request(`avatars?brandId=${encodeURIComponent(brandId)}`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result) })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request, tick])
  const merge = plan => setData(current => ({ ...current, plans: current.plans.some(row => row.id === plan.id) ? current.plans.map(row => row.id === plan.id ? plan : row) : [plan, ...current.plans] }))
  const act = async (path, body, done) => { if (busy) return; setBusy(true); setError(''); try { merge((await request(path, { brandId, ...body })).plan); done?.() } catch (e) { setError(e.message) } finally { setBusy(false) } }
  if (!data) return <p className="iw-context" role={error ? 'alert' : undefined}>{error || '아바타 제작안을 불러오는 중…'}</p>
  const waiting = data.plans.some(plan => [...plan.voiceJobs, ...plan.videoJobs].some(job => ['queued', 'processing'].includes(job.status)))
  return <section className="ob" aria-label="아바타 영상 제작">
    <header className="op-head"><div><h3>아바타 영상</h3><p className="iw-context">제작안 → 음성 확인 → 영상 → 6개 항목 검수 순서로 진행합니다. 여기서 발행되지는 않습니다.</p></div>
      <div className="iw-actions">{waiting && <button type="button" className="iw-button" onClick={() => setTick(value => value + 1)}>상태 새로고침</button>}{canWrite && !form && <button type="button" className="iw-button iw-primary" onClick={() => setForm({ parent: null })}>새 제작안</button>}</div></header>
    {!data.generateEnabled && <p className="iw-context" role="status">이 연결은 초안 생성을 허용하지 않아 음성·영상을 만들 수 없습니다. 제작안 저장과 검수 기록은 할 수 있습니다.</p>}
    {error && <p role="alert" className="iw-alert">{error}</p>}
    {form && <PlanForm key={form.parent?.id ?? 'new'} parent={form.parent} busy={busy} onClose={() => setForm(null)} onSave={body => act('avatars', body, () => setForm(null))}/>}
    {data.plans.length ? data.plans.map(plan => <Plan key={plan.id} plan={plan} checks={data.reviewChecks} canWrite={canWrite} canGenerate={data.generateEnabled} busy={busy} act={act} onRevise={parent => setForm({ parent })}/>) : <p className="iw-context">아직 아바타 제작안이 없습니다.</p>}
  </section>
}
