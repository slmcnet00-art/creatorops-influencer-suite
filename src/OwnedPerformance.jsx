import { useEffect, useMemo, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { FormatSelect } from './OwnedFormats.jsx'
import { toCsv } from '../shared/bulkSheet.js'
import { performanceRows } from '../shared/videoPerformance.js'

const PLATFORM = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', facebook: 'Facebook', threads: 'Threads', twitter: 'X', wordpress: 'WordPress' }
const count = value => value == null ? '미수집' : Math.round(value).toLocaleString('ko-KR')
const date = value => value ? new Date(value).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', year: '2-digit' }) : '미확인'
const SORT = [['recent', '최근 올린 순'], ['views', '지금 조회수 순'], ['1', '1일 조회수 순'], ['3', '3일 조회수 순'], ['7', '7일 조회수 순']]
const FEW = 5

// One row per published video, and the formats side by side. A number nobody measured reads 미수집, never 0.
export function OwnedPerformance({ brandId, canWrite, request }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [notice, setNotice] = useState(''), [tick, setTick] = useState(0), [busy, setBusy] = useState('')
  const [format, setFormat] = useState('all'), [sort, setSort] = useState('recent'), [merged, setMerged] = useState(false), [picked, setPicked] = useState([]), [tagTo, setTagTo] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    request(`performance?brandId=${encodeURIComponent(brandId)}`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setData(result); setError('') } })
      .catch(e => { if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [brandId, request, tick])
  const rows = useMemo(() => performanceRows(data?.rows || [], { format, sort, merged }), [data, format, sort, merged])
  const run = async (label, operation) => { if (busy) return; setBusy(label); setError(''); setNotice(''); try { await operation(); setTick(value => value + 1) } catch (e) { setError(e.message) } finally { setBusy('') } }
  const refresh = () => run('refresh', async () => { const result = await request('metrics/refresh', { brandId }); setNotice(result.checked ? `최근 영상 ${result.checked}개 중 ${result.updated}개의 숫자를 새로 읽었습니다.` : '숫자를 읽을 영상이 아직 없습니다.') })
  const tag = () => run('tag', async () => { const result = await request('performance/tag', { brandId, postIds: picked, formatId: tagTo }); setNotice(`${result.tagged}건에 틀을 지정했습니다.`); setPicked([]) })
  const toggle = ids => setPicked(current => ids.every(id => current.includes(id)) ? current.filter(id => !ids.includes(id)) : [...new Set([...current, ...ids])])
  const download = () => {
    const sheet = [['제목', '상황', '틀', '채널', '올린 날', '지금 조회수', '좋아요', '댓글', '1일', '3일', '7일', '링크'], ...rows.map(row => [row.title, row.topic, row.formatName, row.channels.join(' / '), date(row.publishedAt), row.views, row.likes, row.comments, row.days['1'], row.days['3'], row.days['7'], row.links.map(item => item.url).filter(Boolean).join(' ')])]
    const url = URL.createObjectURL(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' })), link = document.createElement('a')
    link.href = url; link.download = `성과표_${new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })}.csv`; link.click(); URL.revokeObjectURL(url)
  }
  const editable = canWrite && data?.editEnabled
  const day = (row, key) => row.days[key] != null ? count(row.days[key]) : row.ageDays != null && row.ageDays < Number(key) ? '아직' : '미수집'
  return <section className="op" aria-label="성과표">
    <div className="oi-toolbar"><h3>성과표 {data ? `${new Set(data.rows.map(row => row.videoKey)).size}편` : ''}</h3><span className="oi-spacer"/>
      {canWrite && <button type="button" className="iw-button" disabled={Boolean(busy)} onClick={refresh}>{busy === 'refresh' ? '읽는 중… (최대 2분)' : '숫자 새로 읽기'}</button>}<button type="button" className="iw-button" disabled={!rows.length} onClick={download}>엑셀로 받기</button></div>
    {error && <p role="alert" className="iw-alert">{error}</p>}{notice && <p role="status" className="iw-notice">{notice}</p>}
    {data?.compare.length > 0 && <section className="wc-card op-new" aria-label="틀별 비교"><div className="wc-card-head"><h2>틀별 비교</h2></div>
      <div className="iw-table-wrap"><table><thead><tr><th>틀</th><th>영상</th><th>1일 중앙값</th><th>3일 중앙값</th><th>7일 중앙값</th><th>지금 중앙값</th><th>최고</th></tr></thead><tbody>
        {data.compare.map(row => <tr key={row.formatId ?? 'none'}><td><strong>{row.name || '틀 지정 안 함'}</strong>{row.views.known < FEW && <small>숫자가 있는 영상 {row.views.known}건 · 참고만</small>}</td><td>{row.videos}편<small>올린 횟수 {row.posts}건</small></td>
          {['1', '3', '7'].map(key => <td key={key}>{count(row.days[key].median)}{row.days[key].known > 0 && <small>{row.days[key].known}건</small>}</td>)}<td>{count(row.views.median)}</td><td>{count(row.best)}</td></tr>)}
      </tbody></table></div>
      <p className="iw-context op-pad">한 번 올린 것마다의 조회수를 줄 세워 가운데 값을 봅니다. 올린 날이 다르면 지금 조회수보다 3일·7일 값으로 비교하는 편이 정확합니다.</p></section>}
    {data?.rows.length > 0 && <div className="oi-toolbar op-filterbar">
      <label>틀 <select value={format} onChange={event => setFormat(event.target.value)}><option value="all">전체</option>{data.compare.map(row => <option key={row.formatId ?? 'none'} value={String(row.formatId ?? 'none')}>{row.name || '틀 지정 안 함'}</option>)}</select></label>
      <label>정렬 <select value={sort} onChange={event => setSort(event.target.value)}>{SORT.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label className="oa-check"><input type="checkbox" checked={merged} onChange={event => setMerged(event.target.checked)}/>같은 영상은 채널을 합쳐 보기</label></div>}
    {editable && picked.length > 0 && <div className="op-confirm" role="group" aria-label="틀 지정">{picked.length}건 선택<FormatSelect formats={data.formats} value={tagTo} onChange={setTagTo} label="지정할 틀"/><button type="button" className="iw-button iw-primary" disabled={Boolean(busy) || picked.length > 100} onClick={tag}>{busy === 'tag' ? '저장 중…' : tagTo ? '이 틀로 지정' : '틀 지정 풀기'}</button></div>}
    <div className="iw-table-wrap"><table className="op-perf"><thead><tr>{editable && <th><span className="visually-hidden">선택</span></th>}<th>영상</th><th>틀</th><th>올린 날</th><th>1일</th><th>3일</th><th>7일</th><th>지금 조회수</th><th>좋아요</th><th>댓글</th></tr></thead><tbody>
      {rows.map(row => <tr key={row.key}>{editable && <td><input type="checkbox" aria-label={`${row.title} 선택`} checked={row.ids.every(id => picked.includes(id))} onChange={() => toggle(row.ids)}/></td>}
        <td><strong>{row.title || '제목 없음'}</strong>{row.topic && <small>{row.topic}</small>}<small>{row.channels.join(' · ')}{row.links.map((item, index) => item.url && <a key={index} href={item.url} target="_blank" rel="noreferrer" aria-label={`${PLATFORM[item.platform] || item.platform}에서 열기`}> <ExternalLink size={11}/></a>)}</small>{row.links.some(item => item.error) && <small className="op-warn">{row.links.find(item => item.error).error}</small>}</td>
        <td>{row.formatName || <span className="op-none">지정 안 함</span>}</td><td>{date(row.publishedAt)}{row.ageDays != null && <small>{row.ageDays}일 지남</small>}</td>
        {['1', '3', '7'].map(key => <td key={key}>{day(row, key)}</td>)}<td><strong>{count(row.views)}</strong></td><td>{count(row.likes)}</td><td>{count(row.comments)}</td></tr>)}
    </tbody></table>
      {!data && !error && <div className="iw-empty"><p>불러오는 중…</p></div>}
      {data && !data.rows.length && <div className="iw-empty"><h3>아직 올린 영상이 없습니다</h3><p>「대량 올리기」나 「예약 목록」에서 올리면, 올라간 뒤 1시간마다 숫자를 읽어 여기에 쌓입니다.</p></div>}
    </div>
    {data?.rows.length > 0 && <p className="iw-context">숫자는 1시간마다 각 플랫폼에서 읽습니다. 1·3·7일 값은 그날 실제로 읽은 값만 남기고, 읽지 못한 날은 「미수집」입니다.{data.hasMore ? ' 최근 500건까지 보입니다.' : ''}</p>}
  </section>
}
