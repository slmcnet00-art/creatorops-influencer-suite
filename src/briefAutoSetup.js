// Brief auto-setup must only use what the pasted brief says. Industry words are added
// only when the brief itself mentions that industry.
const CATEGORY_SIGNALS = [
  ['펫', /펫|강아지|반려견|반려묘|반려동물|고양이|켄넬/],
  ['뷰티', /뷰티|화장품|스킨케어|메이크업|세럼|크림|선크림|클렌징|향수/],
  ['푸드', /푸드|식품|음식|간식|음료|밀키트|레시피|맛집|커피/],
  ['테크', /테크|전자|가전|스마트폰|노트북|이어폰|디바이스|IT\b/i],
  ['피트니스', /피트니스|운동|헬스|요가|필라테스|러닝|다이어트/],
  ['아웃도어', /아웃도어|캠핑|등산|여행|차량/],
  ['공동구매', /공동구매|공구/],
  ['리뷰', /리뷰|비교|후기/],
]

const DISCOVERY_TERMS = {
  펫: ['펫', '강아지', '반려견', '펫스타그램', '펫 채널'],
  뷰티: ['뷰티', '스킨케어', '뷰티 크리에이터'],
  푸드: ['푸드', '먹스타그램', '푸드 크리에이터'],
  테크: ['테크', 'IT 리뷰', '테크 유튜버'],
  피트니스: ['피트니스', '운동', '홈트'],
  아웃도어: ['아웃도어', '캠핑', '여행'],
}

export function briefCategoryHints(text) {
  const source = String(text || '')
  return CATEGORY_SIGNALS.filter(([, pattern]) => pattern.test(source)).map(([category]) => category)
}

export function briefContextHints(rawText, product = '') {
  const text = String(rawText || '')
  const categories = briefCategoryHints(text)
  const isPet = categories.includes('펫')
  const priceMatch = text.match(/[₩￦]\s*[\d,]+/)
  const hasTravelUseCase = /IATA|항공|비행기|좌석|차량|안전벨트/i.test(text)
  const hasAnxietyUseCase = /분리불안/.test(text)
  const hasProofUseCase = /검증|그래프|측정|규격|비포애프터|Day\s*\d+/i.test(text)
  const keywords = [
    product,
    text.includes('켄넬') ? '켄넬' : '',
    isPet && /이동장|켄넬|캐리어/.test(text) ? '반려견 이동장' : '',
    /IATA/i.test(text) ? 'IATA 항공 규격' : '',
    isPet && /차량|안전벨트/.test(text) ? '차량 안전벨트 고정' : '',
    isPet && /비행기|좌석/.test(text) ? '비행기 좌석 아래 수납' : '',
    hasAnxietyUseCase ? '분리불안' : '',
    isPet && hasAnxietyUseCase ? '펫 퍼스펙티브' : '',
    hasProofUseCase ? '행동 검증' : '',
    isPet && text.includes('사이즈') ? '견체중별 사이즈' : '',
    priceMatch ? `${priceMatch[0].replace(/\s/g, '')} 가격 우위` : '',
    /30\s*일[^\n]{0,12}환불|환불[^\n]{0,12}30\s*일/.test(text) ? '30일 환불 약속' : text.includes('환불') ? '환불 정책' : '',
  ].filter(Boolean)
  const exclusions = [
    text.includes('거명') ? '경쟁사 실명 거명' : '',
    /IATA|항공/i.test(text) ? '항공사 승인 과장' : '',
    hasAnxietyUseCase ? '의학적 치료 효능 과장' : '',
    '안전 보장 단정',
  ].filter(Boolean)
  const industryTerms = categories.flatMap((category) => DISCOVERY_TERMS[category] || [])
  const discoveryTerms = [...new Set([product, text.includes('켄넬') ? '켄넬' : '', ...industryTerms].filter(Boolean))]
  return { categories, isPet, keywords, exclusions, discoveryTerms, priceMatch, hasTravelUseCase }
}
