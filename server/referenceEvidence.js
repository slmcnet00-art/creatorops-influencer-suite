import { referenceKey } from '../shared/referenceCollection.js'
import { guideEvidenceAppendix } from '../src/campaignGuideEvidence.js'
export function preserveSelectedReferenceEvidence(text, references = [], language = 'ko') {
  const seen = new Set(), selected = (Array.isArray(references) ? references : []).filter(r => {
    const key = referenceKey(r?.url) || (['article','image','carousel'].includes(r?.contentType) && /^https:\/\//.test(r?.url || '') ? r.url : '')
    if (!key || seen.has(key)) return false
    seen.add(key); return true
  }).slice(0, 6)
  if (!selected.length) return text
  return text + guideEvidenceAppendix(selected, language).replace('## 참고 콘텐츠 근거 및 적용 방법', '## 선택한 레퍼런스 원본 근거 (자동 보존)').replace('## 参考コンテンツと応用方法', '## 選択した参考資料の原本（自動保存）')
}
