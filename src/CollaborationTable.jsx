import { useMemo, useState } from 'react'
import { Download, Search, Send, Users } from 'lucide-react'
import { creatorOutreachState } from '../shared/campaignProgress.js'
import { guidePlanStatus } from '../shared/shortformGuideLink.js'

const measured = (creator, field) => {
  const pending = creator?.metricsPending || (creator?.needsVerification && !Number(creator.followers))
  const value = Number(creator?.[field])
  return !pending && value > 0 ? value.toLocaleString('ko-KR') : null
}
// Spreadsheet programs run a cell that starts with one of these as a formula.
const cell = value => { const text = String(value ?? ''); return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"` }

// One row per creator assigned to the campaign: outreach, guide and upload read left to right.
export default function CollaborationTable({ campaign, collaborators, outreach, recruited, trackedPosts, canWrite, contactCell, onPrepare, onDiscovery, onGroups }) {
  const [filter, setFilter] = useState('all'), [picked, setPicked] = useState(() => new Set())
  const rows = useMemo(() => collaborators.map(creator => ({ creator, state: creatorOutreachState(creator, { outreach, recruited }), uploads: trackedPosts.filter(post => String(post.creatorId) === String(creator.id)).length })), [collaborators, outreach, recruited, trackedPosts])
  const groups = useMemo(() => { const count = new Map(); rows.forEach(row => count.set(row.state.label, (count.get(row.state.label) || 0) + 1)); return [...count] }, [rows])
  const shown = filter === 'all' || !groups.some(([label]) => label === filter) ? rows : rows.filter(row => row.state.label === filter)
  // Only a creator with an address and no message yet can get a new first mail.
  const ready = row => row.state.label === '후보'
  const chosen = rows.filter(row => ready(row) && picked.has(String(row.creator.id))).map(row => row.creator.id)
  const selectable = shown.filter(ready)
  const toggle = id => setPicked(current => { const next = new Set(current); if (!next.delete(String(id))) next.add(String(id)); return next })
  const toggleAll = () => setPicked(current => { const next = new Set(current), all = selectable.every(row => next.has(String(row.creator.id))); selectable.forEach(row => all ? next.delete(String(row.creator.id)) : next.add(String(row.creator.id))); return next })
  const download = () => {
    const lines = [['크리에이터', '계정', '플랫폼', '팔로워', '평균 조회', '이메일', '섭외', '개인별 가이드', '업로드'], ...shown.map(({ creator, state, uploads }) => [creator.name, creator.handle, creator.platform || '미확인', measured(creator, 'followers') || '미확인', measured(creator, 'averageViews') || '미확인', creator.contactEmail || '', state.label, campaign?.individualContentGuides?.[creator.id]?.guide ? '저장됨' : '생성 전', uploads])]
    const url = URL.createObjectURL(new Blob(['\ufeff' + lines.map(line => line.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
    const link = Object.assign(document.createElement('a'), { href: url, download: `${campaign?.name || '캠페인'}-협업-진행.csv` })
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <>
    <div className="iw-section-heading"><div><h2>인플루언서별 진행</h2><p>{campaign ? `${campaign.name} · 한 줄이 크리에이터 한 명의 섭외 → 가이드 → 업로드입니다.` : '캠페인을 선택하면 배정된 인플루언서가 표시됩니다.'}</p></div>
      <div className="iw-actions">{onDiscovery && <button type="button" className="secondary-button" onClick={onDiscovery}><Search size={15} aria-hidden="true"/> 크리에이터 발굴</button>}{onGroups && <button type="button" className="secondary-button" onClick={onGroups}>저장한 크리에이터</button>}
        {onPrepare && <button type="button" className="primary-button" disabled={!canWrite || !chosen.length} title={chosen.length ? '선택한 사람의 섭외 메일 초안을 만들어 메시지 검토함에 넣습니다. 바로 발송하지 않습니다.' : '아직 메일을 보내지 않은 후보를 선택하세요.'} onClick={() => { onPrepare(chosen); setPicked(new Set()) }}><Send size={15} aria-hidden="true"/> 선택 {chosen.length}명 섭외 메일 준비</button>}</div></div>
    {rows.length > 0 && <div className="iw-collab-bar"><div className="iw-collab-filters" role="group" aria-label="섭외 상태로 좁히기">{[['all', '전체', rows.length], ...groups.map(([label, count]) => [label, label, count])].map(([key, label, count]) => <button type="button" key={key} aria-pressed={(filter === key) || (key === 'all' && shown === rows)} onClick={() => setFilter(key)}>{label} {count}</button>)}</div>
      <button type="button" className="secondary-button compact-button" onClick={download}><Download size={14} aria-hidden="true"/> 내보내기</button></div>}
    <div className="iw-table-wrap"><table className="iw-collab-table"><thead><tr><th>{onPrepare && <input type="checkbox" aria-label="보이는 후보 모두 선택" disabled={!canWrite || !selectable.length} checked={selectable.length > 0 && selectable.every(row => picked.has(String(row.creator.id)))} onChange={toggleAll}/>}</th><th>크리에이터</th><th>플랫폼</th><th>팔로워</th><th>평균 조회</th><th>연락처</th><th>섭외</th><th>개인별 가이드</th><th>업로드</th></tr></thead>
      <tbody>{shown.map(row => { const { creator: c, state, uploads } = row, guide = campaign?.individualContentGuides?.[c.id]; return <tr key={c.id}>
        <td>{onPrepare && <input type="checkbox" aria-label={`${c.name} 선택`} disabled={!canWrite || !ready(row)} title={ready(row) ? '' : state.label === '연락처 없음' ? '이메일을 먼저 입력하세요.' : '이미 메시지가 있습니다. 메시지 탭에서 이어가세요.'} checked={ready(row) && picked.has(String(c.id))} onChange={() => toggle(c.id)}/>}</td>
        <td><strong>{c.name}</strong><small>{c.handle}</small></td><td>{c.platform || '미확인'}</td>
        {['followers', 'averageViews'].map(field => <td key={field} className="iw-num">{measured(c, field) || <span className="iw-unknown">미확인</span>}</td>)}
        <td>{contactCell(c)}</td><td><span className={`wc-chip wc-chip-${state.tone}`}>{state.label}</span></td>
        <td>{guide?.guide ? <details><summary>저장된 가이드 보기</summary><p className={guidePlanStatus(campaign, guide).state === 'stale' ? 'iw-alert' : 'iw-context'}>{guidePlanStatus(campaign, guide).label}</p><p className="iw-context">{guide.generatedAt || '작성 시점 미확인'}</p><pre>{guide.guide}</pre></details> : <span className="iw-unknown">생성 전</span>}</td>
        <td>{uploads ? <span className="wc-chip wc-chip-ok">{uploads}건 등록</span> : <span className="iw-unknown">등록 전</span>}</td></tr> })}</tbody></table>
      {!collaborators.length && <div className="iw-empty"><Users size={25}/><h3>이 캠페인에 배정된 크리에이터가 없습니다</h3><p>발굴하거나 저장한 크리에이터 그룹에서 캠페인에 배정하세요.</p></div>}</div>
  </>
}
