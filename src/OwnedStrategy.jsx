import { useEffect, useState } from 'react'

const PLATFORM = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', threads: 'Threads', facebook: 'Facebook', twitter: 'X', wordpress: 'WordPress' }
const EMPTY = { channelName: '', platform: 'instagram', persona: '', targetAudience: '', tone: '', contentPillars: '', series: '', shortformPerDay: 0, imagePerWeek: 0, articlePerWeek: 0, commentKeyword: '', dmTemplate: '' }
const rhythm = row => [row.shortformPerDay && `숏폼 하루 ${row.shortformPerDay}개`, row.imagePerWeek && `이미지 주 ${row.imagePerWeek}개`, row.articlePerWeek && `글 주 ${row.articlePerWeek}개`].filter(Boolean).join(' · ') || '정하지 않음'

// The brand's channel strategies: who speaks, to whom, about what, and how often.
export function OwnedStrategy({ brandId, canWrite, request }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [tick, setTick] = useState(0)
  const [ai, setAi] = useState({ product: '', target: '', differentiator: '', goal: 'awareness' }), [drafting, setDrafting] = useState(false), [claims, setClaims] = useState([]), [draftError, setDraftError] = useState('')
  const [form, setForm] = useState(null), [busy, setBusy] = useState(false), [saveError, setSaveError] = useState(''), [notice, setNotice] = useState(''), [openId, setOpenId] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    request(`strategies?brandId=${encodeURIComponent(brandId)}`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setData(result); setError('') } })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request, tick])
  const set = key => event => setForm({ ...form, [key]: event.target.type === 'number' ? Math.max(0, Math.floor(Number(event.target.value) || 0)) : event.target.value })
  const save = async event => { event.preventDefault(); if (busy) return; setBusy(true); setSaveError('')
    try { await request('strategies', { brandId, ...form }); setForm(null); setNotice('채널 전략을 저장했습니다.'); setTick(value => value + 1) } catch (e) { setSaveError(e.message) } finally { setBusy(false) } }
  // AI fills the form with a first draft; the person edits it and saves. Nothing is saved or published by drafting.
  const draft = async () => { if (drafting) return; setDrafting(true); setDraftError('')
    try { const result = await request('strategies/draft', { brandId, ...ai, platform: form.platform, channelName: form.channelName }); setForm({ ...form, ...result.form, channelName: form.channelName || result.form.channelName }); setClaims(result.claimsToCheck || []) } catch (e) { setDraftError(e.message) } finally { setDrafting(false) } }
  // A saved strategy is a record: changing it means saving a new one that starts from its values.
  const copy = row => { setForm({ ...Object.fromEntries(Object.keys(EMPTY).map(key => [key, row[key]])), contentPillars: row.contentPillars.join('\n'), series: row.series.join('\n') }); setNotice(''); setSaveError('') }
  return <section className="op" aria-label="채널 전략">
    <div className="oi-toolbar"><h3>채널 전략 {data ? `${data.strategies.length}건` : ''}</h3><span className="oi-spacer"/>
      {canWrite && !form && data && <button type="button" className="iw-button iw-primary" onClick={() => { setForm(EMPTY); setNotice(''); setSaveError('') }}>새 채널 전략</button>}</div>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}</p>}
    {form && <section className="wc-card op-new" aria-label="채널 전략 작성">
      <div className="wc-card-head"><h2>채널 전략 작성</h2><span className="oi-spacer"/><button type="button" className="iw-button" onClick={() => setForm(null)}>닫기</button></div>
      <fieldset className="os-ai op-pad"><legend>AI로 초안 만들기 (오가닉 숏폼 전략)</legend>
        <p className="iw-context">제품과 대상 고객을 적으면 화자·주제·시리즈·훅 공식·4주 실험 계획·업로드 횟수를 아래 양식에 채웁니다. 저장 전에는 어디에도 반영되지 않으며, 내용은 고쳐서 저장하세요. (30초~1분)</p>
        <label>제품·서비스<input value={ai.product} maxLength={300} onChange={event => setAi({ ...ai, product: event.target.value })}/></label>
        <label>대상 고객<input value={ai.target} maxLength={300} onChange={event => setAi({ ...ai, target: event.target.value })}/></label>
        <label>차별점 (확인된 사실만)<input value={ai.differentiator} maxLength={500} onChange={event => setAi({ ...ai, differentiator: event.target.value })}/></label>
        <label>채널 목표<select value={ai.goal} onChange={event => setAi({ ...ai, goal: event.target.value })}><option value="awareness">브랜드 인지도·도달</option><option value="followers">팔로워·구독자 성장</option><option value="leads">문의·구매 전환</option></select></label>
        {draftError && <p role="alert" className="iw-alert">{draftError}</p>}
        {claims.length > 0 && <p role="note" className="od-claims">저장 전 근거 확인이 필요한 표현: {claims.join(' · ')} — 입력한 내용에 없는 단정·자격 표현입니다. 아래 양식에서 고쳐주세요.</p>}
        <div className="iw-actions"><button type="button" className="iw-button" disabled={drafting || !ai.product.trim() || !ai.target.trim()} onClick={draft}>{drafting ? '초안 만드는 중…' : 'AI로 초안 채우기'}</button></div>
      </fieldset>
      <form className="op-editor op-pad" onSubmit={save}>
        <label>채널 이름<input value={form.channelName} maxLength={100} required onChange={set('channelName')}/></label>
        <label>플랫폼<select value={form.platform} onChange={set('platform')}>{(data?.platforms || Object.keys(PLATFORM)).map(id => <option key={id} value={id}>{PLATFORM[id] || id}</option>)}</select></label>
        <label>화자 (누가 말하는 채널인가)<textarea rows={2} value={form.persona} maxLength={2000} onChange={set('persona')}/></label>
        <label>대상 고객<textarea rows={2} value={form.targetAudience} maxLength={1000} onChange={set('targetAudience')}/></label>
        <label>말투<input value={form.tone} maxLength={500} onChange={set('tone')}/></label>
        <label>콘텐츠 주제 (한 줄에 하나)<textarea rows={3} value={form.contentPillars} maxLength={2000} onChange={set('contentPillars')}/></label>
        <label>시리즈 · 훅 공식 · 4주 계획 (한 줄에 하나)<textarea rows={form.series.split('\n').length > 3 ? 9 : 2} value={form.series} maxLength={2000} onChange={set('series')}/></label>
        <fieldset className="os-counts"><legend>업로드 횟수</legend>
          <label>숏폼 / 하루<input type="number" min={0} max={20} value={form.shortformPerDay} onChange={set('shortformPerDay')}/></label>
          <label>이미지 / 주<input type="number" min={0} max={50} value={form.imagePerWeek} onChange={set('imagePerWeek')}/></label>
          <label>글 / 주<input type="number" min={0} max={50} value={form.articlePerWeek} onChange={set('articlePerWeek')}/></label></fieldset>
        <label>댓글 유도 키워드<input value={form.commentKeyword} maxLength={100} onChange={set('commentKeyword')}/></label>
        <label>DM 안내 문구<textarea rows={2} value={form.dmTemplate} maxLength={1000} onChange={set('dmTemplate')}/><small>기록용 문구입니다. 실제 자동 발송은 자동화 탭에서 따로 켭니다.</small></label>
        {saveError && <p role="alert" className="iw-alert">{saveError}</p>}
        <div className="iw-actions"><button type="submit" className="iw-button iw-primary" disabled={busy || !form.channelName.trim()}>{busy ? '저장 중…' : '전략 저장'}</button></div>
      </form></section>}
    <div className="iw-table-wrap"><table><thead><tr><th>채널</th><th>화자·대상</th><th>업로드 횟수</th><th><span className="visually-hidden">열기</span></th></tr></thead><tbody>
      {(data?.strategies || []).map(row => { const open = openId === row.id; return [
        <tr key={row.id}><td><strong>{row.channelName}</strong><small>{PLATFORM[row.platform] || row.platform}</small></td><td>{row.persona || '화자 미입력'}<small>{row.targetAudience || '대상 미입력'}</small></td><td>{rhythm(row)}</td>
          <td><button type="button" className="iw-button" aria-expanded={open} onClick={() => setOpenId(open ? null : row.id)}>{open ? '닫기' : '보기'}</button></td></tr>,
        open && <tr key={row.id + ':detail'} className="op-editor-row"><td colSpan={4}><dl className="os-detail">
          <dt>말투</dt><dd>{row.tone || '미입력'}</dd>
          <dt>콘텐츠 주제</dt><dd>{row.contentPillars.length ? row.contentPillars.join(' · ') : '미입력'}</dd>
          <dt>시리즈</dt><dd>{row.series.length ? row.series.join(' · ') : '미입력'}</dd>
          <dt>댓글 유도 키워드</dt><dd>{row.commentKeyword || '미입력'}</dd>
          <dt>DM 안내 문구</dt><dd>{row.dmTemplate || '미입력'}</dd></dl>
          {canWrite && <div className="iw-actions"><button type="button" className="iw-button" onClick={() => copy(row)}>이 내용으로 새 전략 작성</button></div>}</td></tr>,
      ] })}
    </tbody></table>
      {!data && !error && <div className="iw-empty"><p>불러오는 중…</p></div>}
      {data && !data.strategies.length && <div className="iw-empty"><h3>저장된 채널 전략이 없습니다</h3><p>채널의 화자·대상·주제·업로드 횟수를 정해두면 제작 기준으로 쓸 수 있습니다.</p></div>}
    </div>
  </section>
}
