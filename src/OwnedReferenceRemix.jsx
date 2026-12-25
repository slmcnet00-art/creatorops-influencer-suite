import { useEffect, useState } from 'react'

const STATUS = { ready_for_video_render: '영상 제작 준비됨', approved: '사용 근거 확인됨', awaiting_authorized_source_asset: '원본 파일 필요', review_required: '확인 필요' }
const EMPTY = { template: '', rightsBasis: '', rightsCertified: false, platform: 'instagram', topic: '', ctaKeyword: '', evidenceNote: '', evidenceUrl: '' }

// A remix is a production plan (cut list, narration, upload text) built on someone's video. It is made only
// when the team records why it may use the source; that rule is ContentFlow's and is checked there.
export function ReferenceRemix({ referenceId, brandId, canWrite, request }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [open, setOpen] = useState(false), [form, setForm] = useState(EMPTY), [busy, setBusy] = useState(false), [shown, setShown] = useState(null)
  useEffect(() => { let live = true
    request(`references/remix?brandId=${encodeURIComponent(brandId)}&referenceId=${encodeURIComponent(referenceId)}`).then(d => { if (live) setData(d) }).catch(e => { if (live) setError(e.message) })
    return () => { live = false } }, [referenceId, brandId, request])
  const set = key => event => setForm({ ...form, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value })
  const basis = data?.rightsBases.find(row => row.key === form.rightsBasis), needsEvidence = Boolean(basis?.needsEvidence)
  const ready = form.template && form.rightsBasis && form.rightsCertified && (!needsEvidence || form.evidenceNote.trim() || form.evidenceUrl.trim())
  const make = async event => { event.preventDefault(); if (busy || !ready) return; setBusy(true); setError('')
    try { const result = await request('references/remix', { brandId, referenceId, ...form }); setData({ ...data, remixes: result.remixes }); setShown(result.remix.itemId); setOpen(false); setForm(EMPTY) }
    catch (e) { setError(e.message) } finally { setBusy(false) } }
  if (error && !data) return <p role="alert" className="iw-alert">리믹스 정보를 불러오지 못했습니다: {error}</p>
  if (!data) return <p className="iw-context" role="status">리믹스 정보를 불러오는 중…</p>
  return <section className="or-remix" aria-label="리믹스 제작">
    <h4>리믹스 제작안</h4>
    <p className="iw-context">이 영상의 구조에 새 해설·자막을 얹는 제작안(컷 구성·내레이션·업로드 문구)을 만듭니다. 남의 영상을 쓰는 일이므로 사용 근거를 기록해야 만들 수 있고, 만들어도 자동으로 영상이 제작되거나 발행되지는 않습니다.</p>
    {data.remixes.length === 0 ? <p className="iw-context" role="status">아직 만든 리믹스 제작안이 없습니다.</p> : <ul className="or-remix-list">{data.remixes.map(remix => <li key={remix.itemId}>
      <button type="button" className="iw-button" aria-expanded={shown === remix.itemId} onClick={() => setShown(shown === remix.itemId ? null : remix.itemId)}>{remix.title || '제목 없음'} · {remix.template}</button>
      <span className={`wc-chip wc-chip-${remix.renderReady ? 'ok' : 'type'}`}>{STATUS[remix.status] || '확인 필요'}</span>
      {shown === remix.itemId && <div className="or-remix-body">
        {!remix.renderReady && <p className="iw-context">원본 영상 파일이 연결되지 않아 지금은 제작안만 있습니다.</p>}
        <div className="iw-table-wrap"><table><thead><tr><th scope="col">시간</th><th scope="col">장면</th><th scope="col">자막·내레이션</th><th scope="col">편집 지시</th></tr></thead><tbody>{remix.storyboard.map((row, index) => <tr key={index}><td>{row.time}</td><td>{row.scene}</td><td>{row.subtitle}</td><td>{row.action}</td></tr>)}</tbody></table></div>
        <dl className="os-detail"><dt>업로드 문구</dt><dd>{remix.uploadText || '없음'}</dd></dl></div>}</li>)}</ul>}
    {error && <p role="alert" className="iw-alert">{error}</p>}
    {canWrite && (data.rightsBases.length === 0 ? <p className="iw-context">ContentFlow 관리자 설정에서 허용된 사용 근거가 없어 리믹스를 만들 수 없습니다.</p>
      : !open ? <div className="iw-actions"><button type="button" className="iw-button" onClick={() => { setOpen(true); setError('') }}>리믹스 제작안 만들기</button></div>
      : <form className="op-editor" onSubmit={make} aria-label="리믹스 제작안 만들기">
        <label>리믹스 방식<select value={form.template} required onChange={set('template')}><option value="">선택</option>{data.templates.map(row => <option key={row.key} value={row.key}>{row.label}</option>)}</select><small>{data.templates.find(row => row.key === form.template)?.description || '원본에 무엇을 더할지 고릅니다.'}</small></label>
        <label>올릴 채널<select value={form.platform} onChange={set('platform')}><option value="instagram">Instagram</option><option value="youtube">YouTube</option><option value="tiktok">TikTok</option></select></label>
        <label>주제 <small>비우면 레퍼런스 제목을 씁니다</small><input value={form.topic} maxLength={200} onChange={set('topic')}/></label>
        <label>댓글 유도 키워드 <small>비우면 기본값</small><input value={form.ctaKeyword} maxLength={40} onChange={set('ctaKeyword')}/></label>
        <label className="ob-wide">이 영상을 써도 되는 근거<select value={form.rightsBasis} required onChange={set('rightsBasis')}><option value="">선택</option>{data.rightsBases.map(row => <option key={row.key} value={row.key}>{row.label}</option>)}</select></label>
        {needsEvidence && <><label className="ob-wide">증빙 메모 <small>언제 누구에게 어떻게 허락받았는지</small><textarea rows={2} value={form.evidenceNote} maxLength={1000} onChange={set('evidenceNote')}/></label>
          <label className="ob-wide">증빙 주소 <small>메모와 주소 중 하나는 필요합니다</small><input type="url" value={form.evidenceUrl} maxLength={2000} placeholder="https://" pattern="https://.*" onChange={set('evidenceUrl')}/></label></>}
        <label className="oa-check ob-wide"><input type="checkbox" checked={form.rightsCertified} onChange={set('rightsCertified')}/> 위 근거가 사실이며, 이 영상을 제작에 사용할 권리가 있음을 확인합니다.</label>
        <div className="iw-actions ob-wide"><button type="submit" className="iw-button iw-primary" disabled={busy || !ready}>{busy ? '만드는 중…' : '제작안 만들기'}</button><button type="button" className="iw-button" disabled={busy} onClick={() => setOpen(false)}>그만두기</button></div>
      </form>)}
  </section>
}
