import SaveReferenceToLibrary from './SaveReferenceToLibrary.jsx'
import { referenceKey } from '../shared/referenceCollection.js'
export default function ReferencePlanningActions({ reference, onChoose }) {
  if (!referenceKey(reference?.url) || /이미지|image/i.test(reference?.mediaType || '')) return null
  const seconds = Number(reference?.duration) || 0, length = seconds ? `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}` : ''
  return <div className="reference-planning-actions" aria-label="숏폼 기획에 연결"><button type="button" className="secondary-button compact-button" onClick={() => onChoose('A', reference)}>A · 형식으로 기획</button><button type="button" className="secondary-button compact-button" onClick={() => onChoose('B', reference)}>B · 내용으로 기획</button><SaveReferenceToLibrary reference={reference}/>{length && <small className={seconds > 180 ? 'reference-length is-long' : 'reference-length'}>{seconds > 180 ? `길이 ${length} · 3분을 넘어 자동 영상 분석은 안 됩니다` : `길이 ${length}`}</small>}</div>
}
