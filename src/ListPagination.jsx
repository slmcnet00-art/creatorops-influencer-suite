export default function ListPagination({ value, onChange, label }) {
  if (value.pages < 2) return null
  return <nav className="creator-group-detail-actions" aria-label={`${label} 페이지`}>
    <button type="button" className="secondary-button compact-button" disabled={value.page === 1} onClick={() => onChange(value.page - 1)}>이전</button>
    <span aria-live="polite">{value.page} / {value.pages} · {value.total.toLocaleString('ko-KR')}개 중 {((value.page - 1) * value.size + 1).toLocaleString('ko-KR')}–{Math.min(value.page * value.size, value.total).toLocaleString('ko-KR')}</span>
    <button type="button" className="secondary-button compact-button" disabled={value.page === value.pages} onClick={() => onChange(value.page + 1)}>다음</button>
  </nav>
}
