import { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'

const STATUS = { pending: ['info', '예약됨'], publishing: ['info', '발행 중'], done: ['ok', '발행 완료'], failed: ['danger', '보류·실패'] }
const MEDIA_LABEL = { reel: '릴스', short: '숏폼', shorts: '숏폼', video: '영상', image: '이미지', carousel: '캐러셀', story: '스토리', article: '글', text: '글' }
const LEVEL = { green: ['ok', '발행 가능'], yellow: ['warn', '확인 필요'], red: ['danger', '수정 필요'] }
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

function PostEditor({ post, brandId, canEdit, canPublishNow, blockedReason, serverNow, request, onSaved }) {
  const [form, setForm] = useState({ title: post.title, caption: post.caption, hashtags: post.hashtags, scheduledAt: post.scheduledAt || '' })
  const [preview, setPreview] = useState(null), [busy, setBusy] = useState(''), [error, setError] = useState('')
  const set = key => event => { setForm({ ...form, [key]: event.target.value }); setPreview(null) }
  const run = async (label, operation) => { if (busy) return; setBusy(label); setError(''); try { await operation() } catch (e) { setError(e.message) } finally { setBusy('') } }
  const check = () => run('check', async () => setPreview((await request('guardian/check', { brandId, title: form.title, caption: form.caption, hashtags: form.hashtags, platforms: post.platforms })).guardian))
  const save = () => run('save', async () => { const result = await request('posts/update', { brandId, postId: post.id, ...form }); onSaved(result.blocked ? '저장했지만 검수에서 막혀 발행이 보류됐습니다. 문구를 고쳐 다시 저장하세요.' : '저장했습니다. 예약 시간에 발행됩니다.') })
  // Cancelling and publishing at once cannot be undone, so each asks once more before it runs.
  const [confirming, setConfirming] = useState('')
  const cancel = () => run('delete', async () => { await request('posts/delete', { brandId, postId: post.id }); onSaved('예약을 취소했습니다.') })
  const publishNow = () => run('publish', async () => { await request('posts/publish-now', { brandId, postId: post.id }); onSaved('발행을 시작했습니다. 결과는 잠시 뒤 발행 완료 목록이나 이 목록의 상태에서 확인하세요.') })
  return <form className="op-editor" onSubmit={event => { event.preventDefault(); save() }}>
    <label>제목 (관리용)<input value={form.title} maxLength={300} disabled={!canEdit} onChange={set('title')}/></label>
    <label>캡션<textarea rows={6} value={form.caption} maxLength={5000} disabled={!canEdit} onChange={set('caption')}/></label>
    <label>해시태그<input value={form.hashtags} maxLength={2000} disabled={!canEdit} onChange={set('hashtags')}/></label>
    <label>예약 시간<input type="datetime-local" value={form.scheduledAt} min={serverNow} disabled={!canEdit} required onChange={set('scheduledAt')}/><small>ContentFlow 서버 시각 기준입니다. 지금 서버 시각은 {clock(serverNow)}입니다.</small></label>
    <div><small>검수 결과 {preview ? '(지금 입력한 문구)' : '(저장된 문구)'}</small><GuardianResult guardian={preview || post.guardian}/></div>
    {error && <p role="alert" className="iw-alert">{error}</p>}
    {canEdit ? <div className="iw-actions"><button type="button" className="iw-button" disabled={Boolean(busy)} onClick={check}>{busy === 'check' ? '검수 중…' : '저장 전 검수'}</button><button type="submit" className="iw-button iw-primary" disabled={Boolean(busy) || !form.scheduledAt}>{busy === 'save' ? '저장 중…' : '저장하고 다시 검수'}</button>
      <span className="oi-spacer"/>
      {confirming === '' && <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setConfirming('delete')}>예약 취소</button>}
      {confirming === '' && canPublishNow && post.status === 'pending' && post.guardian?.level !== 'red' && <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setConfirming('publish')}>지금 발행</button>}
      {confirming === 'delete' && <span className="op-confirm" role="group" aria-label="예약 취소 확인">이 예약을 삭제할까요? 되돌릴 수 없습니다.<button type="button" className="iw-button op-danger" disabled={Boolean(busy)} onClick={cancel}>{busy === 'delete' ? '취소하는 중…' : '예약 삭제'}</button><button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setConfirming('')}>그만두기</button></span>}
      {confirming === 'publish' && <span className="op-confirm" role="group" aria-label="즉시 발행 확인">저장된 문구로 {post.accountName}의 {post.platforms.map(item => PLATFORM[item] || item).join(' · ')}에 지금 올립니다. 올린 뒤에는 여기서 되돌릴 수 없습니다.<button type="button" className="iw-button iw-primary" disabled={Boolean(busy)} onClick={publishNow}>{busy === 'publish' ? '발행 시작 중…' : '지금 발행'}</button><button type="button" className="iw-button" disabled={Boolean(busy)} onClick={() => setConfirming('')}>그만두기</button></span>}
    </div> : <p className="iw-context" role="status">{blockedReason}</p>}
  </form>
}

const MEDIA_ACCEPT = { short: 'video/', video: 'video/', image: 'image/', carousel: 'image/' }

// A new scheduled post: an account, where it goes, a Drive file, the text and a future time.
function NewPost({ brandId, request, onDone, onClose }) {
  const [options, setOptions] = useState(null), [files, setFiles] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState('')
  const [form, setForm] = useState({ accountId: '', staggerMinutes: 30, mediaType: 'short', platforms: [], title: '', caption: '', hashtags: '', driveFileId: '', scheduledAt: '' })
  const [preview, setPreview] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    request(`posts/options?brandId=${encodeURIComponent(brandId)}`, undefined, controller.signal)
      .then(result => { if (controller.signal.aborted) return; setOptions(result); setForm(f => ({ ...f, accountId: String(result.accounts[0]?.id || ''), platforms: result.platforms.slice(0, 1) })) })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request])
  // A value of g:<id> means an account group: one post per account in it, on each account's own platform.
  const group = form.accountId.startsWith('g:') ? (options?.groups || []).find(item => 'g:' + item.id === form.accountId) : null
  const media = options?.mediaTypes.find(item => item.id === form.mediaType), needsFile = media?.needsFile !== false
  const set = key => event => { setForm({ ...form, [key]: event.target.value }); if (['title', 'caption', 'hashtags'].includes(key)) setPreview(null) }
  const run = async (label, operation) => { if (busy) return; setBusy(label); setError(''); try { await operation() } catch (e) { setError(e.message) } finally { setBusy('') } }
  const loadFiles = () => run('files', async () => { const result = await request(`posts/drive-files?brandId=${encodeURIComponent(brandId)}`); setFiles(result.files); if (result.error) setError(result.error) })
  const check = () => run('check', async () => setPreview((await request('guardian/check', { brandId, title: form.title, caption: form.caption, hashtags: form.hashtags, platforms: form.platforms })).guardian))
  const shownFiles = (files || []).filter(file => !MEDIA_ACCEPT[form.mediaType] || file.mimeType.startsWith(MEDIA_ACCEPT[form.mediaType]))
  const chosen = (files || []).find(file => file.id === form.driveFileId)
  const save = () => run('save', async () => {
    const result = await request('posts/create', { brandId, ...(group ? { groupId: group.id, staggerMinutes: Number(form.staggerMinutes) || 0 } : { accountId: Number(form.accountId) }), mediaType: form.mediaType, platforms: group ? [] : form.platforms, title: form.title, caption: form.caption, hashtags: form.hashtags, driveFileId: needsFile ? form.driveFileId : '', driveFileName: needsFile ? chosen?.name || '' : '', scheduledAt: form.scheduledAt })
    if (result.posts?.length > 1) return onDone(`계정 ${result.posts.length}개에 예약을 한 건씩 만들었습니다.${result.posts.some(post => post.status === 'failed') ? ' 일부는 검수에서 막혀 보류됐습니다. 목록에서 문구를 고쳐 다시 저장하세요.' : ''}`)
    onDone(result.post.status === 'failed' ? '예약을 만들었지만 검수에서 막혀 발행이 보류됐습니다. 목록에서 문구를 고쳐 다시 저장하세요.' : '예약을 만들었습니다. 예약 시간에 발행됩니다.')
  })
  const toggle = id => setForm({ ...form, platforms: form.platforms.includes(id) ? form.platforms.filter(item => item !== id) : [...form.platforms, id] })
  const ready = form.accountId && (group || form.platforms.length) && form.scheduledAt && (needsFile ? form.driveFileId : form.caption.trim())
  return <section className="wc-card op-new" aria-label="새 예약 만들기">
    <div className="wc-card-head"><h2>새 예약 만들기</h2><span className="oi-spacer"/><button type="button" className="iw-button" onClick={onClose}>닫기</button></div>
    {!options ? <p className="iw-context op-pad" role={error ? 'alert' : undefined}>{error || '불러오는 중…'}</p> : !options.accounts.length ? <p className="iw-context op-pad" role="status">이 브랜드에 연결된 채널 계정이 없습니다. 채널 계정 탭에서 계정을 먼저 연결해주세요.</p> : <form className="op-editor op-pad" onSubmit={event => { event.preventDefault(); save() }}>
      <label>발행 계정<select value={form.accountId} onChange={set('accountId')}>{options.accounts.map(item => <option key={item.id} value={item.id}>{item.name} ({PLATFORM[item.platform] || item.platform})</option>)}{options.groups?.length > 0 && <optgroup label="계정 그룹 (계정마다 한 건씩)">{options.groups.map(item => <option key={'g' + item.id} value={'g:' + item.id}>{item.name} · 계정 {item.accountIds.length}개</option>)}</optgroup>}</select></label>
      {group && <label>계정 사이 간격 (분)<input type="number" min={0} max={1440} value={form.staggerMinutes} onChange={set('staggerMinutes')}/><small>그룹의 계정 {group.accountIds.length}개에 예약이 한 건씩 생기고, 두 번째 계정부터 이 간격만큼 늦게 발행됩니다. 같은 영상을 동시에 올리면 노출이 줄 수 있어 간격을 두는 편이 안전합니다. 각 예약은 그 계정의 플랫폼으로만 나갑니다.</small></label>}
      <label>콘텐츠 유형<select value={form.mediaType} onChange={event => setForm({ ...form, mediaType: event.target.value, driveFileId: '' })}>{options.mediaTypes.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            {!group && <fieldset className="op-platforms"><legend>발행 플랫폼</legend>{options.platforms.map(id => <label key={id}><input type="checkbox" checked={form.platforms.includes(id)} onChange={() => toggle(id)}/>{PLATFORM[id] || id}</label>)}<small>이 브랜드에 계정이 연결된 플랫폼만 고를 수 있습니다.</small></fieldset>}
      {needsFile && <div className="op-files"><small>올릴 파일 (Google Drive)</small>
        {files === null ? <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={loadFiles}>{busy === 'files' ? '불러오는 중…' : 'Drive 파일 불러오기'}</button> : shownFiles.length ? <select aria-label="Drive 파일" value={form.driveFileId} onChange={set('driveFileId')}><option value="">파일 선택</option>{shownFiles.map(file => <option key={file.id} value={file.id}>{file.name}</option>)}</select> : <p className="iw-context">이 유형에 맞는 파일이 없습니다. Drive에 올린 뒤 다시 불러오세요.</p>}
        {files !== null && <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={loadFiles}>다시 불러오기</button>}
        <small>최근 수정한 영상·이미지 50개까지 보입니다.</small></div>}
      <label>제목 {form.mediaType === 'article' ? '' : '(관리용)'}<input value={form.title} maxLength={300} onChange={set('title')}/></label>
      <label>{needsFile ? '캡션' : '본문'}<textarea rows={6} value={form.caption} maxLength={5000} onChange={set('caption')}/></label>
      {needsFile && <label>해시태그<input value={form.hashtags} maxLength={2000} onChange={set('hashtags')}/></label>}
      <label>예약 시간<input type="datetime-local" value={form.scheduledAt} min={options.serverNow} required onChange={set('scheduledAt')}/><small>ContentFlow 서버 시각 기준입니다. 지금 서버 시각은 {clock(options.serverNow)}입니다.</small></label>
      {preview && <div><small>검수 결과 (지금 입력한 문구)</small><GuardianResult guardian={preview}/></div>}
      {error && <p role="alert" className="iw-alert">{error}</p>}
      <div className="iw-actions"><button type="button" className="iw-button" disabled={Boolean(busy)} onClick={check}>{busy === 'check' ? '검수 중…' : '저장 전 검수'}</button><button type="submit" className="iw-button iw-primary" disabled={Boolean(busy) || !ready}>{busy === 'save' ? '만드는 중…' : '예약 만들기'}</button></div>
    </form>}
  </section>
}

// Scheduled and published posts of the brand's own channels: make, change, cancel, and with its
// own permission publish at once.
export function OwnedPosts({ brandId, canWrite, request, attentionOnly = false }) {
  const [status, setStatus] = useState('open'), [tick, setTick] = useState(0), [openId, setOpenId] = useState(null), [notice, setNotice] = useState(''), [creating, setCreating] = useState(false)
  const { data, error } = usePosts(brandId, attentionOnly ? 'open' : status, request, tick)
  const rows = (data?.posts || []).filter(post => !attentionOnly || post.status === 'failed' || ['yellow', 'red'].includes(post.guardian?.level))
  const reason = post => !canWrite ? '수정 권한이 없는 계정입니다.' : !data.editEnabled ? '이 제작 브랜드 연결은 조회 전용입니다. 「제작 브랜드 연결」에서 "예약 만들기·수정"을 허용해 다시 연결하면 여기서 만들고 고칠 수 있습니다.' : !post.editable ? '발행 중이거나 이미 발행된 콘텐츠는 바꿀 수 없습니다.' : ''
  return <section className="op" aria-label={attentionOnly ? '검수 확인이 필요한 예약 콘텐츠' : '예약·발행 콘텐츠'}>
    <div className="oi-toolbar">
      {!attentionOnly && <div role="group" aria-label="발행 상태" className="oi-filter">{[['open', '예약·보류'], ['done', '발행 완료']].map(([id, label]) => <button type="button" key={id} aria-pressed={status === id} onClick={() => { setStatus(id); setOpenId(null) }}>{label}</button>)}</div>}
      {attentionOnly && <h3>검수 확인이 필요한 예약 콘텐츠 {data ? `${rows.length}건` : ''}</h3>}
      <span className="oi-spacer"/>
      {!attentionOnly && canWrite && data?.editEnabled && !creating && <button type="button" className="iw-button iw-primary" onClick={() => { setCreating(true); setNotice('') }}>새 예약 만들기</button>}
    </div>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}</p>}
    {!attentionOnly && data && !data.editEnabled && <p className="iw-context" role="status">{reason({ editable: true })}</p>}
    {creating && <NewPost brandId={brandId} request={request} onClose={() => setCreating(false)} onDone={message => { setCreating(false); setNotice(message); setStatus('open'); setTick(value => value + 1) }}/>}
    <div className="iw-table-wrap"><table><thead><tr><th>콘텐츠</th><th>계정·플랫폼</th><th>{status === 'done' && !attentionOnly ? '발행 시각' : '예약 시간'}</th><th>상태</th><th>검수</th><th><span className="visually-hidden">열기</span></th></tr></thead><tbody>
      {rows.map(post => { const [tone, label] = STATUS[post.status] || ['type', post.status]; const level = post.guardian && LEVEL[post.guardian.level]; const open = openId === post.id; return [
        <tr key={post.id}><td><strong>{post.title || '제목 없음'}</strong><small>{MEDIA_LABEL[post.mediaType] || post.mediaType}{post.fileName ? ` · ${post.fileName}` : ''}</small></td>
          <td>{post.accountName}<small>{post.platforms.map(item => PLATFORM[item] || item).join(' · ')}</small></td>
          <td>{clock(post.status === 'done' ? post.publishedAt : post.scheduledAt)}</td>
          <td><span className={`wc-chip wc-chip-${tone}`}>{label}</span>{post.error && <small>{post.error}</small>}</td>
          <td>{level ? <span className={`wc-chip wc-chip-${level[0]}`}>{level[1]}</span> : '기록 없음'}</td>
          <td><button type="button" className="iw-button" aria-expanded={open} onClick={() => { setOpenId(open ? null : post.id); setNotice('') }}>{open ? '닫기' : post.editable ? '검수·수정' : '보기'}</button></td></tr>,
        open && <tr key={post.id + ':edit'} className="op-editor-row"><td colSpan={6}><PostEditor key={post.id} post={post} brandId={brandId} canEdit={canWrite && data.editEnabled && post.editable} canPublishNow={Boolean(data.publishNowEnabled)} blockedReason={reason(post)} serverNow={data.serverNow} request={request} onSaved={message => { setNotice(message); setOpenId(null); setTick(value => value + 1) }}/></td></tr>,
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
        <div className="iw-actions"><button type="submit" className="iw-button iw-primary" disabled={busy || !(form.caption.trim() || form.title.trim())} title={form.caption.trim() || form.title.trim() ? undefined : '제목이나 캡션을 입력하면 검수할 수 있습니다'}>{busy ? '검수 중…' : '검수하기'}</button></div>
      </form>
    </section>
  </>
}
