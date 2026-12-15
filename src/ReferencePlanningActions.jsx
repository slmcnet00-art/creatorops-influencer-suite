import SaveReferenceToLibrary from './SaveReferenceToLibrary.jsx'
import { referenceKey } from '../shared/referenceCollection.js'
export default function ReferencePlanningActions({ reference, onChoose }) {
  if (!referenceKey(reference?.url) || /이미지|image/i.test(reference?.mediaType || '')) return null
  return <div className="reference-planning-actions" aria-label="숏폼 기획에 연결"><button type="button" className="secondary-button compact-button" onClick={() => onChoose('A', reference)}>A · 형식으로 기획</button><button type="button" className="secondary-button compact-button" onClick={() => onChoose('B', reference)}>B · 내용으로 기획</button><SaveReferenceToLibrary reference={reference}/></div>
}
