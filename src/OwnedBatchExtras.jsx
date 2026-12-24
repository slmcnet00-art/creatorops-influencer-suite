import { useEffect, useState } from 'react'

const TYPE = { shortform: '숏폼', image: '이미지·카드뉴스', article: '글' }
const PLATFORM = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', facebook: 'Facebook', threads: 'Threads', wordpress: 'WordPress', naver_blog: '네이버 블로그 (수동 발행 준비)' }
const clock = value => (value ? value.replace('T', ' ').slice(0, 16) : '미확인')

// Approved items of a batch become pending posts. One go per batch; what could not be scheduled is listed with its reason.
export function BatchSchedule({ data, brandId, canWrite, request, onDone }) {
  const kinds = [...new Set(data.rows.map(row => row.contentType))].filter(kind => data.schedulePlatforms[kind])
  const approved = data.rows.filter(row => row.status === 'draft_approved').length
  const [form, setForm] = useState({ startAt: '', itemsPerDay: 1, intervalDays: 1, minutesBetween: 60, platforms: {} }), [busy, setBusy] = useState(false), [error, setError] = useState(''), [confirming, setConfirming] = useState(false), [result, setResult] = useState(null)
  const toggle = (kind, platform) => { const list = form.platforms[kind] || []; setForm({ ...form, platforms: { ...form.platforms, [kind]: list.includes(platform) ? list.filter(p => p !== platform) : [...list, platform] } }); setConfirming(false) }
  const chosen = Object.fromEntries(kinds.map(kind => [kind, form.platforms[kind] || []]).filter(([, list]) => list.length))
  const ready = form.startAt && form.startAt > data.serverNow && Object.keys(chosen).length > 0
  const send = async () => { if (busy) return; setBusy(true); setError('')
    try { const next = await request('batches/schedule', { brandId, batchId: data.batch.id, startAt: form.startAt, platformsByType: chosen, itemsPerDay: form.itemsPerDay, intervalDays: form.intervalDays, minutesBetween: form.minutesBetween }); setResult(next); onDone(next) } catch (e) { setError(e.message) } finally { setBusy(false); setConfirming(false) } }
  const summary = result && <div role="status" className="iw-notice ob-result"><strong>예약 {result.scheduled.length}건{result.manual.length ? ` · 수동 발행 준비 ${result.manual.length}건` : ''}{result.skipped.length ? ` · 넘기지 못함 ${result.skipped.length}건` : ''}</strong>
    {result.scheduled.length > 0 && <ul>{result.scheduled.map(row => <li key={row.postId}>{row.title} — {clock(row.scheduledAt)} · {row.platforms.map(p => PLATFORM[p] || p).join(', ')}{row.status === 'failed' ? ' · 검수에서 막혀 발행되지 않습니다' : ''}</li>)}</ul>}
    {result.skipped.length > 0 && <ul>{result.skipped.map(row => <li key={row.itemId}>{row.title} — {row.reason}</li>)}</ul>}
    <span>예약한 항목은 예약·발행 탭에서 시간과 문구를 바꾸거나 취소할 수 있습니다.</span></div>
  if (data.batch.status === 'batch_scheduled') return <section className="ob-extra" aria-label="배치 예약">{summary}<p className="iw-context" role="status">이 배치는 이미 예약으로 넘겼습니다. 남은 항목은 예약·발행 탭에서 새 예약으로 올리세요.</p></section>
  if (!canWrite) return null
  if (!data.scheduleEnabled) return <section className="ob-extra" aria-label="배치 예약"><p className="iw-context" role="status">이 연결은 예약 만들기를 허용하지 않아 여기서 예약으로 넘길 수 없습니다.</p></section>
  return <section className="ob-extra" aria-label="배치 예약"><h4>승인한 항목을 예약으로 넘기기</h4>
    {summary}
    <p className="iw-context">승인한 항목 {approved}건만 넘어갑니다. 한 배치에 한 번만 할 수 있으니 승인을 마친 뒤 진행하세요. 숏폼·이미지는 업로드할 Drive 파일이 연결돼 있어야 예약됩니다.</p>
    <div className="op-editor">
      <label>첫 예약 시간<input type="datetime-local" value={form.startAt} min={data.serverNow} onChange={event => { setForm({ ...form, startAt: event.target.value }); setConfirming(false) }}/><small>ContentFlow 서버 시각 기준입니다. 지금 서버 시각은 {clock(data.serverNow)}입니다.</small></label>
      <label>하루 게시 수<select value={form.itemsPerDay} onChange={event => setForm({ ...form, itemsPerDay: Number(event.target.value) })}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}개</option>)}</select></label>
      <label>게시일 간격<select value={form.intervalDays} onChange={event => setForm({ ...form, intervalDays: Number(event.target.value) })}>{[1, 2, 3, 7].map(n => <option key={n} value={n}>{n}일마다</option>)}</select></label>
      <label>같은 날 게시 간격<select value={form.minutesBetween} onChange={event => setForm({ ...form, minutesBetween: Number(event.target.value) })}>{[30, 60, 120, 180, 360].map(n => <option key={n} value={n}>{n}분</option>)}</select></label>
      {kinds.map(kind => <fieldset key={kind} className="op-platforms ob-wide"><legend>{TYPE[kind]} 채널</legend>{data.schedulePlatforms[kind].map(platform => <label key={platform}><input type="checkbox" checked={(form.platforms[kind] || []).includes(platform)} onChange={() => toggle(kind, platform)}/> {PLATFORM[platform] || platform}</label>)}</fieldset>)}
    </div>
    {error && <p role="alert" className="iw-alert">{error}</p>}
    {!confirming ? <div className="iw-actions"><button type="button" className="iw-button iw-primary" disabled={busy || !ready || !approved} onClick={() => setConfirming(true)}>예약으로 넘기기</button>{!approved && <span className="iw-context">승인한 항목이 없습니다.</span>}</div>
      : <span className="op-confirm" role="group" aria-label="배치 예약 확인">승인한 {approved}건을 {clock(form.startAt)}부터 예약합니다. 예약 시간이 되면 실제 채널에 발행됩니다.<button type="button" className="iw-button iw-primary" disabled={busy} onClick={send}>{busy ? '넘기는 중…' : '예약 확정'}</button><button type="button" className="iw-button" disabled={busy} onClick={() => setConfirming(false)}>그만두기</button></span>}
  </section>
}

// Per-country versions of one generated draft. They are drafts for review and are not scheduled from here.
export function BatchLocalize({ row, batchId, brandId, canWrite, request }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [form, setForm] = useState({ primary: 'ko-KR', targets: [] }), [confirming, setConfirming] = useState(false), [openId, setOpenId] = useState(null), [notice, setNotice] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    request(`batches/localizations?brandId=${encodeURIComponent(brandId)}&batchId=${batchId}`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result) })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, batchId, request])
  if (!data) return <p className="iw-context" role={error ? 'alert' : undefined}>{error || '국가별 버전을 불러오는 중…'}</p>
  const mine = data.variants.filter(variant => variant.sourceItemId === row.id)
  const toggle = locale => { setForm({ ...form, targets: form.targets.includes(locale) ? form.targets.filter(t => t !== locale) : [...form.targets, locale] }); setConfirming(false) }
  const send = async () => { if (busy) return; setBusy(true); setError(''); setNotice('')
    try { const result = await request('batches/localize', { brandId, batchId, itemId: row.id, primaryLocale: form.primary, targets: form.targets.filter(t => t !== form.primary) }); setData(current => ({ ...current, variants: result.variants })); setNotice(`국가별 버전 ${result.made}건을 만들었습니다.${result.waiting ? ` ${result.waiting}건은 번역에 실패해 대기 상태로 남았습니다.` : ''}`) } catch (e) { setError(e.message) } finally { setBusy(false); setConfirming(false) } }
  const label = locale => data.markets.find(market => market.locale === locale)?.country || locale
  return <section className="og" aria-label="국가별 버전"><h4>국가별 버전</h4>
    {mine.length ? <table className="ob-rows"><thead><tr><th>국가</th><th>제목</th><th>상태</th><th><span className="visually-hidden">열기</span></th></tr></thead><tbody>
      {mine.map(variant => { const open = openId === variant.id; return [
        <tr key={variant.id}><td>{variant.country || variant.locale}{variant.primary ? ' (주 운영)' : ''}</td><td>{variant.title}</td><td><span className={`wc-chip wc-chip-${variant.waiting ? 'warn' : 'ok'}`}>{variant.waiting ? '번역 대기' : '검토 대기'}</span></td>
          <td>{variant.caption || variant.script ? <button type="button" className="iw-button" aria-expanded={open} onClick={() => setOpenId(open ? null : variant.id)}>{open ? '닫기' : '내용 보기'}</button> : ''}</td></tr>,
        open && <tr key={variant.id + ':c'}><td colSpan={4}><div className="ob-draft">{variant.script && <p>{variant.script}</p>}{variant.caption && <p>{variant.caption}</p>}</div></td></tr>,
      ] })}</tbody></table> : <p className="iw-context">아직 만든 국가별 버전이 없습니다.</p>}
    {notice && <p role="status" className="iw-notice">{notice}</p>}{error && <p role="alert" className="iw-alert">{error}</p>}
    {!canWrite ? null : !data.generateEnabled ? <p className="iw-context" role="status">이 연결은 초안 생성을 허용하지 않아 여기서 국가별 버전을 만들 수 없습니다.</p> : <div className="op-editor">
      <label>주 운영 국가<select value={form.primary} onChange={event => { setForm({ primary: event.target.value, targets: form.targets.filter(t => t !== event.target.value) }); setConfirming(false) }}>{data.markets.map(market => <option key={market.locale} value={market.locale}>{market.country}</option>)}</select></label>
      <fieldset className="op-platforms ob-wide"><legend>추가로 만들 국가 (선택, 최대 9개)</legend>{data.markets.filter(market => market.locale !== form.primary).map(market => <label key={market.locale}><input type="checkbox" checked={form.targets.includes(market.locale)} disabled={!form.targets.includes(market.locale) && form.targets.length >= 9} onChange={() => toggle(market.locale)}/> {market.country}</label>)}</fieldset>
      {!confirming ? <div className="iw-actions"><button type="button" className="iw-button" disabled={busy} onClick={() => setConfirming(true)}>국가별 버전 만들기</button></div>
        : <span className="op-confirm" role="group" aria-label="국가별 버전 확인">{[form.primary, ...form.targets].map(label).join(', ')} 버전을 만듭니다. 번역에 AI 사용 요금이 발생할 수 있습니다.<button type="button" className="iw-button iw-primary" disabled={busy} onClick={send}>{busy ? '만드는 중… (최대 2분)' : '만들기'}</button><button type="button" className="iw-button" disabled={busy} onClick={() => setConfirming(false)}>그만두기</button></span>}
      <p className="iw-context">국가별 버전은 검토용 초안입니다. 여기서 예약되거나 발행되지 않습니다.</p>
    </div>}
  </section>
}
