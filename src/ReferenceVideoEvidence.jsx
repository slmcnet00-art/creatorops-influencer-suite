import { analyzedReference } from '../shared/referenceVideoAnalysis.js'

export default function ReferenceVideoEvidence({ reference, role, busy, canAnalyze, onAnalyze }) {
  const ready = analyzedReference(reference), analysis = reference?.videoAnalysis
  if (!reference) return null
  return <div className="sf-video-analysis">
    <div className="sf-video-actions"><button type="button" className="secondary-button" disabled={busy || !canAnalyze} onClick={() => onAnalyze(role, reference)}>{ready ? '영상 다시 분석' : '영상·음성 분석'}</button><label>원본 MP4로 분석<input aria-label={`${role} 원본 MP4로 분석`} type="file" accept="video/mp4,.mp4" disabled={busy || !canAnalyze} onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) onAnalyze(role, reference, file) }}/></label></div>
    {!ready && <p>공개 원본 링크로 실제 화면·음성을 분석합니다. 접근이 제한된 영상은 사용 권한이 있는 MP4(180초·20MB 이하)를 올려주세요.</p>}
    {ready && <details open className="sf-video-evidence"><summary>실영상 AI 분석 · {analysis.duration.toFixed(1)}초 · {analysis.fps}fps 표본</summary><p>음성: {({ speech: '대화', music: '음악', mixed: '대화·음악', silent: '없음', unclear: '불명확' })[analysis.audioStatus]} · {new Date(analysis.analyzedAt).toLocaleDateString('ko-KR')} · 분석 ID {analysis.receiptId}</p>
      <dl><dt>{role === 'A' ? '가져올 형식' : '가져올 내용'}</dt><dd>{role === 'A' ? [analysis.form.hook, analysis.form.composition, analysis.form.pacing].join(' · ') : [analysis.content.topic, analysis.content.problem, analysis.content.progression].join(' · ')}</dd></dl>
      <details><summary>시간대별 화면·음성 근거 {analysis.segments.length}개</summary>{analysis.segments.map((s, i) => <article key={i}><strong>{role}:S{i + 1} · {s.start}–{s.end}초</strong><p>화면: {s.visual}</p>{s.speech && <p>음성 요약: {s.speech}</p>}{s.onScreenText && <p>화면 글자: {s.onScreenText}</p>}<small>소리: {s.audio || '없음·불명확'} · 전환: {s.transition}</small></article>)}</details>
      <small>{analysis.limitations.join(' · ')}</small>
    </details>}
  </div>
}
