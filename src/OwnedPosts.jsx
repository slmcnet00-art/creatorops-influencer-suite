import { useEffect, useState } from 'react'
import { ExternalLink, ShieldCheck } from 'lucide-react'
import { contentflowLink } from '../shared/integratedWorkspace.js'

const STATUS = { pending: ['info', '예약됨'], publishing: ['info', '발행 중'], done: ['ok', '발행 완료'], failed: ['danger', '보류·실패'] }
const LEVEL = { green: ['ok', '출고 가능'], yellow: ['warn', '확인 필요'], red: ['danger', '수정 필요'] }
const PLATFORM = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', facebook: 'Facebook', threads: 'Threads', x: 'X' }
const clock = value => value ? value.replace('T', ' ') : '시간 미정'

export function GuardianResult({ guardian }) {
  if (!guardian) return <span className="wc-chip wc-chip-type">검수 기록 없음</span>
  const [tone, label] = LEVEL[guardian.level]
  return <div className="op-guardian"><span className={`wc-chip wc-chip-${tone}`}><ShieldCheck size={13} aria-hidden="true"/>{label}</span>
    {guardian.findings.length > 0 && <ul>{guardian.findings.map((finding, index) => <li key={index}><strong>{finding.message}</strong>{finding.suggestion && <small>{finding.suggestion}</small>}</li>)}</ul>}
  </div>
}

function usePosts(brandId, status, request, tick) {
  const [state, setState] = useState({ data: null, error: '' })
  useEffect(() => {
    const controller = new AbortController()
    request(`posts?brandId=${encodeURIComponent(brandId)}&status=${status}`, undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) setState({ data, error: '' }) })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setState({ data: null, error: e.message }) })
    return () => controller.abort()
  }, [brandId, status, request, tick])
  return state
}

function PostEditor({ post, brandId, canEdit, blockedReason, serverNow, request, onSaved }) {
  const [form, setForm] = useState({ title: post.title, caption: post.caption, hashtags: post.hashtags, scheduledAt: post.scheduledAt || '' })
  const [preview, setPreview] = useState(null), [busy, setBusy] = useState(''), [error, setError] = useState('')
  const set = key => event => { setForm({ ...form, [key]: event.target.value }); setPreview(null) }
  const run = async (label, operation) => { if (busy) return; setBusy(label); setError(''); try { await operation() } catch (e) { setError(e.message) } finally { setBusy('') } }
  const check = () => run('check', async () => setPreview((await request('guardian/check', { brandId, title: form.title, caption: form.caption, hashtags: form.hashtags, platforms: post.platforms })).guardian))
  const save = () => run('save', async () => { const result = await request('posts/update', { brandId, postId: post.id, ...form }); onSaved(result.blocked ? '저장했지만 검수에서 막혀 발행이 보류됐습니다. 문구를 고쳐 다시 저장하세요.' : '저장했습니다. 예약 시간에 발행됩니다.') })
  return <form className="op-editor" onSubmit={event => { event.preventDefault(); save() }}>
    <label>제목 (관리용)<input value={form.title} maxLength={300} disabled={!canEdit} onChange={set('title')}/></label>
    <label>캡션<textarea rows={6} value={form.caption} maxLength={5000} disabled={!canEdit} onChange={set('caption')}/></label>
    <label>해시태그<input value={form.hashtags} maxLength={2000} disabled={!canEdit} onChange={set('hashtags')}/></label>
    <label>예약 시간<input type="datetime-local" value={form.scheduledAt} min={serverNow} disabled={!canEdit} required onChange={set('scheduledAt')}/><small>ContentFlow 서버 시각 기준입니다. 지금 서버 시각은 {clock(serverNow)}입니다.</small></label>
    <div><small>검수 결과 {preview ? '(지금 입력한 문구)' : '(저장된 문구)'}</small><GuardianResult guardian={preview || post.guardian}/></div>
    {error && <p role="alert" className="iw-alert">{error}</p>}
    {canEdit ? <div className="iw-actions"><button type="button" className="iw-button" disabled={Boolean(busy)} onClick={check}>{busy === 'check' ? '검수 중…' : '저장 전 검수'}</button><button type="submit" className="iw-button iw-primary" disabled={Boolean(busy) || !form.scheduledAt}>{busy === 'save' ? '저장 중…' : '저장하고 다시 검수'}</button></div> : <p className="iw-context" role="status">{blockedReason}</p>}
  </form>
}

// Scheduled and published posts of the brand's own channels. Editing changes text and time only;
// nothing here publishes at once.
export function OwnedPosts({ brandId, canWrite, request, attentionOnly = false }) {
  const [status, setStatus] = useState('open'), [tick, setTick] = useState(0), [openId, setOpenId] = useState(null), [notice, setNotice] = useState('')
  const { data, error } = usePosts(brandId, attentionOnly ? 'open' : status, request, tick)
  const rows = (data?.posts || []).filter(post => !attentionOnly || post.status === 'failed' || ['yellow', 'red'].includes(post.guardian?.level))
  const create = contentflowLink('/posts/')
  const reason = post => !canWrite ? '수정 권한이 없는 계정입니다.' : !data.editEnabled ? '이 제작 브랜드 연결은 조회 전용입니다. ContentFlow에서 "예약 콘텐츠의 캡션·예약 시간 변경 허용"을 켠 연결 코드로 다시 연결하면 여기서 고칠 수 있습니다.' : !post.editable ? '발행 중이거나 이미 발행된 콘텐츠는 바꿀 수 없습니다.' : ''
  return <section className="op" aria-label={attentionOnly ? '검수 확인이 필요한 예약 콘텐츠' : '예약·발행 콘텐츠'}>
    <div className="oi-toolbar">
      {!attentionOnly && <div role="group" aria-label="발행 상태" className="oi-filter">{[['open', '예약·보류'], ['done', '발행 완료']].map(([id, label]) => <button type="button" key={id} aria-pressed={status === id} onClick={() => { setStatus(id); setOpenId(null) }}>{label}</button>)}</div>}
      {attentionOnly && <h3>검수 확인이 필요한 예약 콘텐츠 {data ? `${rows.length}건` : ''}</h3>}
      <span className="oi-spacer"/>
      {!attentionOnly && create && <a className="iw-button" href={create} target="_blank" rel="noreferrer">새 예약 만들기<ExternalLink size={13}/></a>}
    </div>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}</p>}
    <div className="iw-table-wrap"><table><thead><tr><th>콘텐츠</th><th>계정·플랫폼</th><th>{status === 'done' && !attentionOnly ? '발행 시각' : '예약 시간'}</th><th>상태</th><th>검수</th><th><span className="visually-hidden">열기</span></th></tr></thead><tbody>
      {rows.map(post => { const [tone, label] = STATUS[post.status] || ['type', post.status]; const level = post.guardian && LEVEL[post.guardian.level]; const open = openId === post.id; return [
        <tr key={post.id}><td><strong>{post.title || '제목 없음'}</strong><small>{post.mediaType}{post.fileName ? ` · ${post.fileName}` : ''}</small></td>
          <td>{post.accountName}<small>{post.platforms.map(item => PLATFORM[item] || item).join(' · ')}</small></td>
          <td>{clock(post.status === 'done' ? post.publishedAt : post.scheduledAt)}</td>
          <td><span className={`wc-chip wc-chip-${tone}`}>{label}</span>{post.error && <small>{post.error}</small>}</td>
          <td>{level ? <span className={`wc-chip wc-chip-${level[0]}`}>{level[1]}</span> : '기록 없음'}</td>
          <td><button type="button" className="iw-button" aria-expanded={open} onClick={() => { setOpenId(open ? null : post.id); setNotice('') }}>{open ? '닫기' : post.editable ? '검수·수정' : '보기'}</button></td></tr>,
        open && <tr key={post.id + ':edit'} className="op-editor-row"><td colSpan={6}><PostEditor key={post.id} post={post} brandId={brandId} canEdit={canWrite && data.editEnabled && post.editable} blockedReason={reason(post)} serverNow={data.serverNow} request={request} onSaved={message => { setNotice(message); setOpenId(null); setTick(value => value + 1) }}/></td></tr>,
      ] })}
    </tbody></table>
      {!data && !error && <div className="iw-empty"><p>불러오는 중…</p></div>}
      {data && !rows.length && <div className="iw-empty"><h3>{attentionOnly ? '검수에서 걸린 예약 콘텐츠가 없습니다' : status === 'done' ? '발행 완료된 콘텐츠가 없습니다' : '예약된 콘텐츠가 없습니다'}</h3></div>}
    </div>
    {data?.hasMore && <p className="iw-context">최근 100건만 표시합니다.</p>}
  </section>
}

// The pre-publish check on its own: paste a caption, see what would hold it back.
export function OwnedReview({ brandId, canWrite, request }) {
  const [form, setForm] = useState({ title: '', caption: '', hashtags: '' }), [result, setResult] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const set = key => event => { setForm({ ...form, [key]: event.target.value }); setResult(null) }
  const check = async event => { event.preventDefault(); if (busy) return; setBusy(true); setError(''); try { setResult((await request('guardian/check', { brandId, ...form, platforms: [] })).guardian) } catch (e) { setError(e.message) } finally { setBusy(false) } }
  return <>
    <OwnedPosts brandId={brandId} canWrite={canWrite} request={request} attentionOnly/>
    <section className="wc-card op-check" aria-label="문구 출고 검수">
      <div className="wc-card-head"><h2>문구 미리 검수</h2></div>
      <form className="op-editor" onSubmit={check}>
        <p className="iw-context">발행 전에 캡션을 붙여 넣어 과장·금지 표현, 표시 누락 같은 위험을 확인합니다. 규칙 기반 점검이며 저장되지 않습니다.</p>
        <label>제목<input value={form.title} maxLength={300} onChange={set('title')}/></label>
        <label>캡션<textarea rows={5} value={form.caption} maxLength={5000} onChange={set('caption')}/></label>
        <label>해시태그<input value={form.hashtags} maxLength={2000} onChange={set('hashtags')}/></label>
        {error && <p role="alert" className="iw-alert">{error}</p>}
        {result && <GuardianResult guardian={result}/>}
        <div className="iw-actions"><button type="submit" className="iw-button iw-primary" disabled={busy || !(form.caption.trim() || form.title.trim())}>{busy ? '검수 중…' : '검수하기'}</button></div>
      </form>
    </section>
  </>
}
