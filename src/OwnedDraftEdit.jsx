import { useState } from 'react'

const SCRIPT = [['thumbnailCopy', '썸네일 문구', 300, 1], ['concept', '컨셉', 1000, 2], ['voiceoverScript', '내레이션 대본', 8000, 8], ['uploadText', '업로드 문구', 4000, 4]]
const IMAGE = [['concept', '컨셉', 3000, 2], ['composition', '구도', 3000, 2], ['textOverlay', '이미지 안 문구', 3000, 3], ['caption', '캡션', 3000, 4], ['hashtags', '해시태그', 3000, 1], ['cta', '행동 유도', 3000, 1]]
const ARTICLE = [['title', '제목', 300, 1], ['metaDescription', '요약 설명', 500, 2], ['intro', '도입', 4000, 4], ['conclusion', '맺음말', 4000, 4], ['tags', '태그', 500, 1]]

// Wording edits of a stored draft. Scenes and the shooting package are not edited here; the plan's
// confirmed hook, must-keep scenes and CTA have to stay, and the first version is kept on the server.
export function DraftEditor({ draft, brandId, request, onSaved, onClose }) {
  const kind = draft.kind, [variant, setVariant] = useState(0)
  const source = kind === 'shortform' ? draft.scripts[variant] : kind === 'image' ? draft.image : draft.article
  const list = kind === 'shortform' ? SCRIPT : kind === 'image' ? IMAGE : ARTICLE
  const initial = from => ({ ...Object.fromEntries(list.map(([key]) => [key, from[key] || ''])), ...(kind === 'article' ? { sections: from.sections.map(row => ({ ...row })) } : {}) })
  const [form, setForm] = useState(() => initial(source)), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const pick = index => { setVariant(index); setForm(initial(draft.scripts[index])); setError('') }
  const save = async event => { event.preventDefault(); if (busy) return; setBusy(true); setError('')
    const fields = Object.fromEntries(list.filter(([key]) => form[key] !== (source[key] || '')).map(([key]) => [key, form[key]]))
    if (kind === 'article' && JSON.stringify(form.sections) !== JSON.stringify(source.sections)) fields.sections = form.sections
    if (!Object.keys(fields).length) { setBusy(false); setError('바뀐 내용이 없습니다.'); return }
    try { onSaved((await request('drafts/edit', { brandId, itemId: draft.itemId, ...(kind === 'shortform' ? { variant } : {}), fields })).draft) } catch (e) { setError(e.message) } finally { setBusy(false) } }
  return <form className="op-editor od-edit" onSubmit={save} aria-label="초안 문구 수정">
    {kind === 'shortform' && draft.scripts.length > 1 && <label>고칠 대본<select value={variant} onChange={event => pick(Number(event.target.value))}>{draft.scripts.map((_, index) => <option key={index} value={index}>대본 {index + 1}</option>)}</select></label>}
    {list.map(([key, label, limit, rows]) => <label key={key}>{label}{rows > 1 ? <textarea rows={rows} value={form[key]} maxLength={limit} onChange={event => setForm({ ...form, [key]: event.target.value })}/> : <input value={form[key]} maxLength={limit} onChange={event => setForm({ ...form, [key]: event.target.value })}/>}</label>)}
    {kind === 'article' && form.sections.map((row, index) => <fieldset key={index} className="od-section"><legend>본문 {index + 1}</legend>
      <label>소제목<input value={row.subtitle} maxLength={300} onChange={event => setForm({ ...form, sections: form.sections.map((item, i) => i === index ? { ...item, subtitle: event.target.value } : item) })}/></label>
      <label>내용<textarea rows={5} value={row.content} maxLength={8000} onChange={event => setForm({ ...form, sections: form.sections.map((item, i) => i === index ? { ...item, content: event.target.value } : item) })}/></label></fieldset>)}
    <p className="iw-context">{kind === 'shortform' ? '장면 구성과 촬영 패키지는 여기서 바꾸지 않습니다. ' : ''}기획에서 확정한 훅·필수 장면·CTA 문구가 빠지면 저장되지 않습니다. 처음 만든 초안은 따로 보관됩니다.</p>
    {error && <p role="alert" className="iw-alert">{error}</p>}
    <div className="iw-actions"><button type="submit" className="iw-button iw-primary" disabled={busy}>{busy ? '저장 중…' : '수정 저장'}</button><button type="button" className="iw-button" disabled={busy} onClick={onClose}>그만두기</button></div>
  </form>
}
