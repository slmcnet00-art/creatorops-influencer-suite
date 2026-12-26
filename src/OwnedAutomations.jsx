import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'

const PLATFORM = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', facebook: 'Facebook', threads: 'Threads' }
const STEP = { comment_reply: '공개 답글', dm_text: 'DM 발송', follow_gate: '팔로우 확인', delay: '대기', condition: '단어별 분기' }
const HELP = { comment_reply: '댓글 아래에 누구나 보이게 달립니다.', dm_text: '댓글 단 사람에게만 전달됩니다.', follow_gate: '팔로우한 사람에게만 다음 DM을 보냅니다. 아직 팔로우하지 않았으면 팔로우를 부탁하는 DM을 먼저 보냅니다.', delay: '다음 단계 전에 잠시 기다립니다.', condition: '댓글에 들어 있는 단어에 따라 다른 답을 보냅니다. 위에서부터 처음 맞는 것 하나만 보냅니다.' }
const LIMIT = { comment_reply: 1, dm_text: 1, follow_gate: 1, delay: 3, condition: 1 }
const branch = () => ({ keyword: '', action: 'comment_reply', variants: [''] })
const blank = type => type === 'condition' ? { type, branches: [branch()] } : type === 'delay' ? { type, seconds: 3 } : type === 'follow_gate' ? { type, followUrl: '', requestMessage: '' } : { type, variants: [''] }

// Checks the sequence the way the server will, so the reason shows before saving.
function problem(steps) {
  const types = steps.map(step => step.type)
  const fork = steps.find(step => step.type === 'condition')
  if (!fork && !types.some(type => type === 'comment_reply' || type === 'dm_text')) return '공개 답글과 DM 중 하나는 넣어주세요.'
  if (steps.some(step => step.variants && !step.variants.some(text => text.trim())) || fork?.branches.some(item => !item.variants.some(text => text.trim()))) return '문구가 비어 있는 단계가 있습니다.'
  if (fork && types.includes('follow_gate')) return '단어별 분기는 팔로우 확인과 함께 쓸 수 없습니다.'
  if (fork && new Set(fork.branches.map(item => item.keyword.trim().toLowerCase())).size !== fork.branches.length) return '같은 단어의 분기가 두 개 있습니다. 단어를 비운 분기는 하나만 둘 수 있습니다.'
  if (types.includes('follow_gate')) {
    if (!types.includes('dm_text') || types.indexOf('dm_text') < types.indexOf('follow_gate')) return '팔로우 확인 뒤에 팔로워에게 보낼 DM을 넣어주세요.'
    if (!/^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]{1,30}\/?$/.test(steps[types.indexOf('follow_gate')].followUrl.trim())) return '팔로우할 Instagram 프로필 주소를 입력해주세요. 예: https://www.instagram.com/brand/'
  }
  return ''
}

function RuleForm({ rule, accounts, brandId, request, onDone, onCancel }) {
  const [form, setForm] = useState({ accountId: rule?.accountId ?? accounts[0]?.id ?? '', name: rule?.name || '', keyword: rule?.keyword || '' })
  const [steps, setSteps] = useState(rule ? null : [blank('comment_reply')]), [busy, setBusy] = useState(false), [error, setError] = useState(''), [locked, setLocked] = useState(false)
  const platform = rule?.platform || accounts.find(item => String(item.id) === String(form.accountId))?.platform, instagram = platform === 'instagram'
  useEffect(() => {
    if (!rule) return
    const controller = new AbortController()
    request(`flows/steps?brandId=${encodeURIComponent(brandId)}&flowId=${rule.id}`, undefined, controller.signal).then(result => { if (controller.signal.aborted) return; setLocked(!result.editable); setSteps(result.steps.map(step => step.variants ? { ...step, variants: step.variants.length ? step.variants : [''] } : step.type === 'condition' ? { ...step, branches: step.branches || [] } : step)) }).catch(e => { if (e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [rule, brandId, request])
  const set = key => event => setForm({ ...form, [key]: event.target.value })
  const patch = (index, change) => setSteps(steps.map((step, i) => i === index ? { ...step, ...change } : step))
  const move = (index, by) => { const next = [...steps]; [next[index], next[index + by]] = [next[index + by], next[index]]; setSteps(next) }
  // Switching to an account without DMs drops the steps that only Instagram can run.
  const visible = steps?.filter(step => instagram || (step.type !== 'dm_text' && step.type !== 'follow_gate')) || []
  const at = step => steps.indexOf(step)
  // The branch step always stays last; new steps go in before it.
  const add = type => { const fork = steps.findIndex(step => step.type === 'condition'); setSteps(type === 'condition' || fork < 0 ? [...steps, blank(type)] : [...steps.slice(0, fork), blank(type), ...steps.slice(fork)]) }
  const patchBranch = (step, n, change) => patch(at(step), { branches: step.branches.map((item, i) => i === n ? { ...item, ...change } : item) })
  const count = type => visible.filter(step => step.type === type).length
  const issue = steps ? problem(visible) : ''
  const save = async event => {
    event.preventDefault(); if (busy || issue || locked) return; setBusy(true); setError('')
    const body = visible.map(step => step.type === 'condition' ? { type: step.type, branches: step.branches.map(item => ({ keyword: item.keyword.trim(), action: instagram ? item.action : 'comment_reply', variants: item.variants.map(text => text.trim()).filter(Boolean) })) } : step.variants ? { type: step.type, variants: step.variants.map(text => text.trim()).filter(Boolean) } : step.type === 'follow_gate' ? { type: step.type, followUrl: step.followUrl.trim(), requestMessage: step.requestMessage.trim() } : { type: step.type, seconds: Number(step.seconds) })
    try { await request('flows/steps', { brandId, ...(rule ? { flowId: rule.id } : { accountId: Number(form.accountId) }), name: form.name, keyword: form.keyword, steps: body }); onDone(rule ? '규칙을 저장했습니다.' : '규칙을 만들었습니다. 꺼진 상태로 저장되며, 확인 후 켜세요.') }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  if (!steps) return <div className="op-editor">{error ? <p role="alert" className="iw-alert">{error}</p> : <p className="iw-context">단계를 불러오는 중…</p>}<div className="iw-actions"><button type="button" className="iw-button" onClick={onCancel}>닫기</button></div></div>
  return <form className="op-editor oa-rule" onSubmit={save}>
    {!rule && <label>계정<select value={form.accountId} required onChange={set('accountId')}>{accounts.map(item => <option key={item.id} value={item.id}>{PLATFORM[item.platform] || item.platform} · {item.name}</option>)}</select></label>}
    <label>규칙 이름<input value={form.name} maxLength={120} required disabled={locked} onChange={set('name')}/></label>
    <label>댓글에 이 단어가 있으면<input value={form.keyword} maxLength={120} placeholder="비워 두면 모든 댓글" disabled={locked} onChange={set('keyword')}/></label>
    {locked && <p className="iw-alert ob-wide" role="status">분기가 여러 겹이거나 분기 뒤에 다른 단계가 이어지는 규칙입니다. 여기서 저장하면 일부가 사라질 수 있어 내용만 보여 줍니다. 새 규칙으로 다시 만든 뒤 이 규칙은 꺼 주세요.</p>}
    <ol className="oa-rule-steps ob-wide" aria-label="실행 순서">{visible.map((step, index) => <li key={index}>
      <div className="oa-rule-head"><strong>{index + 1}. {STEP[step.type] || step.type}</strong><small>{HELP[step.type]}</small>{!locked && <span className="oa-rule-tools">
        <button type="button" className="iw-button" aria-label={`${index + 1}단계 위로`} disabled={index === 0 || step.type === 'condition'} onClick={() => move(at(step), -1)}><ArrowUp size={13}/></button>
        <button type="button" className="iw-button" aria-label={`${index + 1}단계 아래로`} disabled={index === visible.length - 1 || visible[index + 1].type === 'condition'} onClick={() => move(at(step), 1)}><ArrowDown size={13}/></button>
        <button type="button" className="iw-button" aria-label={`${index + 1}단계 삭제`} disabled={visible.length === 1} onClick={() => setSteps(steps.filter((_, i) => i !== at(step)))}><Trash2 size={13}/></button></span>}</div>
      {step.variants && <>{step.variants.map((text, n) => <label key={n}>{step.variants.length > 1 ? `문구 ${n + 1}` : '문구'}<textarea rows={step.type === 'dm_text' ? 4 : 2} value={text} maxLength={2000} disabled={locked} onChange={event => patch(at(step), { variants: step.variants.map((item, i) => i === n ? event.target.value : item) })}/>
          {step.variants.length > 1 && !locked && <button type="button" className="iw-button oa-rule-drop" onClick={() => patch(at(step), { variants: step.variants.filter((_, i) => i !== n) })}>이 문구 빼기</button>}</label>)}
        {!locked && step.variants.length < 5 && <button type="button" className="iw-button oa-rule-more" onClick={() => patch(at(step), { variants: [...step.variants, ''] })}>문구 추가 ({step.variants.length}/5)</button>}
        {step.variants.length > 1 && <small>문구가 여러 개면 보낼 때마다 차례로 돌아가며 씁니다.</small>}</>}
      {step.type === 'follow_gate' && <><label>팔로우할 프로필 주소<input type="url" value={step.followUrl} maxLength={200} placeholder="https://www.instagram.com/brand/" disabled={locked} onChange={event => patch(at(step), { followUrl: event.target.value })}/></label>
        <label>팔로우 부탁 문구 <small>선택 · 비우면 기본 문구</small><textarea rows={2} value={step.requestMessage} maxLength={1000} disabled={locked} onChange={event => patch(at(step), { requestMessage: event.target.value })}/></label></>}
      {step.type === 'condition' && <><ol className="oa-rule-branches">{step.branches.map((item, n) => <li key={n}>
          <div className="oa-rule-branch-head"><label>댓글에 이 단어가 있으면<input value={item.keyword} maxLength={60} placeholder="비우면 그 밖의 모든 댓글" disabled={locked} onChange={event => patchBranch(step, n, { keyword: event.target.value })}/></label>
            <label>보낼 것<select value={instagram ? item.action : 'comment_reply'} disabled={locked || !instagram} onChange={event => patchBranch(step, n, { action: event.target.value })}><option value="comment_reply">공개 답글</option>{instagram && <option value="dm_text">DM</option>}</select></label>
            {!locked && step.branches.length > 1 && <button type="button" className="iw-button" aria-label={`분기 ${n + 1} 삭제`} onClick={() => patch(at(step), { branches: step.branches.filter((_, i) => i !== n) })}><Trash2 size={13}/></button>}</div>
          {item.variants.map((text, v) => <label key={v}>{item.variants.length > 1 ? `문구 ${v + 1}` : '문구'}<textarea rows={2} value={text} maxLength={2000} disabled={locked} onChange={event => patchBranch(step, n, { variants: item.variants.map((line, i) => i === v ? event.target.value : line) })}/>
            {item.variants.length > 1 && !locked && <button type="button" className="iw-button oa-rule-drop" onClick={() => patchBranch(step, n, { variants: item.variants.filter((_, i) => i !== v) })}>이 문구 빼기</button>}</label>)}
          {!locked && item.variants.length < 5 && <button type="button" className="iw-button oa-rule-more" onClick={() => patchBranch(step, n, { variants: [...item.variants, ''] })}>문구 추가 ({item.variants.length}/5)</button>}
        </li>)}</ol>
        {!locked && step.branches.length < 6 && <button type="button" className="iw-button oa-rule-more" onClick={() => patch(at(step), { branches: [...step.branches, branch()] })}>분기 추가 ({step.branches.length}/6)</button>}</>}
      {step.type === 'delay' && <label>대기 시간(초)<input type="number" min={1} max={60} value={step.seconds} disabled={locked} onChange={event => patch(at(step), { seconds: event.target.value === '' ? '' : Number(event.target.value) })}/></label>}
    </li>)}</ol>
    {!locked && visible.length < 6 && <div className="iw-actions ob-wide oa-rule-add" role="group" aria-label="단계 추가">{Object.keys(LIMIT).filter(type => instagram || type === 'comment_reply' || type === 'delay' || type === 'condition').map(type => <button key={type} type="button" className="iw-button" disabled={count(type) >= LIMIT[type] || (type === 'condition' && count('follow_gate') > 0) || (type === 'follow_gate' && count('condition') > 0)} onClick={() => add(type)}>+ {STEP[type]}</button>)}</div>}
    {!instagram && <p className="iw-context ob-wide">이 플랫폼은 DM 자동 발송을 지원하지 않아 공개 답글만 설정합니다.</p>}
    {issue && !locked && <p className="iw-context ob-wide" role="status">{issue}</p>}
    {error && <p role="alert" className="iw-alert ob-wide">{error}</p>}
    <div className="iw-actions ob-wide"><button type="button" className="iw-button" onClick={onCancel}>{locked ? '닫기' : '취소'}</button>{!locked && <button type="submit" className="iw-button iw-primary" disabled={busy || Boolean(issue)}>{busy ? '저장 중…' : '저장'}</button>}</div>
  </form>
}

export default function OwnedAutomations({ brandId, canWrite, request }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [notice, setNotice] = useState(''), [tick, setTick] = useState(0), [editing, setEditing] = useState(null), [busy, setBusy] = useState(false), [report, setReport] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    request(`flows?brandId=${encodeURIComponent(brandId)}`, undefined, controller.signal).then(result => { if (!controller.signal.aborted) setData(result) }).catch(e => { if (e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request, tick])
  const canEdit = canWrite && data?.editEnabled
  const done = message => { setEditing(null); setNotice(message); setError(''); setReport(null); setTick(value => value + 1) }
  const toggle = async flow => { if (busy) return; setBusy(true); setError(''); setNotice(''); const turnOn = !flow.active; try { await request('flows/toggle', { brandId, flowId: flow.id, active: turnOn }); done(turnOn ? '규칙을 켰습니다. 조건에 맞는 댓글에 자동으로 발송됩니다.' : '규칙을 껐습니다.') } catch (e) { setError(e.message) } finally { setBusy(false) } }
  const test = async flow => { if (busy) return; setBusy(true); setError(''); setNotice(''); setReport(null); try { setReport({ id: flow.id, name: flow.name, ...await request('flows/test', { brandId, flowId: flow.id }) }) } catch (e) { setError(e.message) } finally { setBusy(false) } }
  return <section className="op" aria-label="댓글·DM 자동 응답 규칙">
    <div className="iw-section-heading"><div><h2>자동 응답 규칙</h2><p>댓글이 달렸을 때 공개 답글, 팔로우 확인, DM을 어떤 순서로 보낼지 정합니다. 문구는 단계마다 여러 개를 넣어 돌려 쓸 수 있습니다.</p></div>
      <div className="iw-actions">{canEdit && data.accounts.length > 0 && <button type="button" className="iw-button iw-primary" onClick={() => { setEditing('new'); setNotice('') }}>규칙 만들기</button>}</div></div>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}</p>}
    {data && !data.liveEnabled && <p className="iw-alert" role="status">자동 발송이 서비스 설정에서 꺼져 있습니다. 규칙을 만들고 고칠 수는 있지만 켤 수 없고, 댓글 답글과 DM은 자동으로 나가지 않습니다.</p>}
    {data && canWrite && !data.editEnabled && <p className="iw-context" role="status">이 제작 브랜드 연결은 조회 전용입니다. 「제작 브랜드 연결」에서 "댓글 답글·DM 보내기"를 허용해 다시 연결하면 여기서 규칙을 만들고 켤 수 있습니다.</p>}
    {report && <section className="wc-card oa-rule-report" aria-label="연결 테스트 결과"><div className="wc-card-head"><h2>연결 테스트 · {report.name}</h2><span className={`wc-chip wc-chip-${report.passed ? 'ok' : 'danger'}`}>{report.passed ? '모두 통과' : '확인 필요'}</span><span className="oi-spacer"/><button type="button" className="iw-button" onClick={() => setReport(null)}>닫기</button></div>
      <div className="oc-body"><p className="iw-context">저장된 규칙을 가상의 상황에 돌려 본 결과입니다. 실제 고객에게는 아무것도 보내지 않았고, 플랫폼과의 실제 연결을 확인한 것은 아닙니다. 공개 답글·팔로우 확인·DM이 모두 들어간 구성을 기준으로 판정합니다.</p>
        <ul className="oa-rule-results">{report.results.map(row => <li key={row.label}><span className={`wc-chip wc-chip-${row.passed ? 'ok' : 'danger'}`}>{row.passed ? '통과' : '실패'}</span>{row.label}</li>)}</ul></div></section>}
    {editing === 'new' && <div className="wc-card op-check"><div className="wc-card-head"><h2>새 규칙</h2></div><div><RuleForm accounts={data.accounts} brandId={brandId} request={request} onDone={done} onCancel={() => setEditing(null)}/></div></div>}
    <div className="iw-table-wrap"><table><thead><tr><th>규칙</th><th>계정</th><th>조건</th><th>순서</th><th>상태</th><th><span className="visually-hidden">작업</span></th></tr></thead><tbody>
      {(data?.flows || []).map(flow => { const open = editing === flow.id, gated = flow.steps.some(step => step.type === 'follow_gate'), fork = flow.steps.findIndex(step => step.type === 'condition'), shown = fork < 0 ? flow.steps : flow.steps.slice(0, fork + 1); return [
        <tr key={flow.id}><td><strong>{flow.name}</strong></td><td>{PLATFORM[flow.platform] || flow.platform} · {flow.accountName}</td><td>{flow.keyword ? `"${flow.keyword}" 포함 댓글` : '모든 댓글'}</td>
          <td>{shown.length ? shown.map(step => STEP[step.type] || step.type).join(' → ') : '단계 없음'}</td>
          <td><span className={`wc-chip wc-chip-${flow.active ? 'ok' : 'type'}`}>{flow.active ? '켜짐' : '꺼짐'}</span></td>
          <td><div className="iw-actions">{canEdit && <button type="button" className="iw-button" disabled={busy || (!flow.active && !data.liveEnabled)} title={!flow.active && !data.liveEnabled ? '자동 발송이 서비스 설정에서 꺼져 있어 켤 수 없습니다' : undefined} onClick={() => toggle(flow)}>{flow.active ? '끄기' : '켜기'}</button>}{canEdit && gated && <button type="button" className="iw-button" disabled={busy} onClick={() => test(flow)}>연결 테스트</button>}<button type="button" className="iw-button" aria-expanded={open} onClick={() => { setEditing(open ? null : flow.id); setNotice('') }}>{open ? '닫기' : canEdit ? '수정' : '보기'}</button></div></td></tr>,
        open && <tr key={flow.id + ':edit'} className="op-editor-row"><td colSpan={6}>{canEdit ? <RuleForm key={flow.id} rule={flow} accounts={data.accounts} brandId={brandId} request={request} onDone={done} onCancel={() => setEditing(null)}/> : <ol className="oa-rule-read">{flow.steps.map((step, index) => <li key={index}><strong>{STEP[step.type] || step.type}</strong>{step.text && <span>{step.text}</span>}</li>)}</ol>}</td></tr>,
      ] })}
    </tbody></table>{!data && !error && <div className="iw-empty"><p>불러오는 중…</p></div>}{data && !data.flows.length && <div className="iw-empty"><h3>자동 응답 규칙이 없습니다</h3><p>규칙이 없으면 댓글과 DM은 받은편지함에서 직접 답합니다.</p></div>}</div>
  </section>
}
