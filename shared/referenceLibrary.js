export const LIBRARY_CATEGORIES = [
  { id:'beauty',name:'뷰티·스킨케어',terms:['뷰티','화장','미스트','에센스','메이크업','skincare','makeup','beauty','コスメ','メイク','スキンケア'],queries:{KR:'스킨케어',JP:'コスメ',US:'skincare'} },
  { id:'fashion',name:'패션·스타일',terms:['패션','코디','옷','fashion','outfit','style tips','ファッション','コーデ'],queries:{KR:'패션 코디',JP:'ファッション コーデ',US:'fashion outfit styling'} },
  { id:'food',name:'푸드·레시피',terms:['요리','레시피','푸드','식비','음식','food','recipe','cooking','meal','レシピ','料理','グルメ'],queries:{KR:'요리 레시피 식비 절약',JP:'簡単 レシピ 節約料理',US:'easy recipe budget meals'} },
  { id:'fitness',name:'건강·운동·다이어트',terms:['다이어트','운동','홈트','fitness','workout','diet','healthy','ダイエット','筋トレ'],queries:{KR:'운동 다이어트 꿀팁',JP:'ダイエット 筋トレ',US:'fitness workout healthy tips'} },
  { id:'home',name:'리빙·생활용품',terms:['살림','청소','정리','생활용품','인테리어','cleaning','organizing','home hacks','掃除','収納','暮らし'],queries:{KR:'살림 청소 생활용품 꿀팁',JP:'掃除 収納 暮らし',US:'cleaning organizing home hacks'} },
  { id:'travel',name:'여행·지역',terms:['여행','숙소','관광','travel','trip','hotel','旅行','観光'],queries:{KR:'여행 꿀팁',JP:'旅行 おすすめ',US:'travel tips destinations'} },
  { id:'parenting',name:'육아·키즈',terms:['육아','아기','키즈','parenting','baby','kids','育児','子育て','赤ちゃん'],queries:{KR:'육아 아기 꿀팁',JP:'育児 子育て',US:'parenting baby tips'} },
  { id:'pets',name:'반려동물',terms:['강아지','고양이','반려','pet','puppy','kitten','dog','cat','犬','猫','ペット'],queries:{KR:'반려동물 강아지 고양이',JP:'犬 猫 ペット',US:'pet dog cat care'} },
  { id:'tech',name:'테크·앱·디지털',terms:['스마트폰','테크','전자기기','앱 추천','tech','gadget','smartphone','app tips','ガジェット','スマホ'],queries:{KR:'스마트폰 앱 꿀팁',JP:'スマホ ガジェット 便利',US:'tech gadgets app tips'} },
  { id:'lifestyle',name:'일상·자기관리',terms:['일상','루틴','자기관리','routine','lifestyle','productivity','vlog','ルーティン','日常'],queries:{KR:'일상 루틴 자기관리',JP:'ルーティン 日常',US:'daily routine lifestyle'} },
]
const text = r => `${r.title || ''} ${r.description || ''} ${r.topic || ''} ${Array.isArray(r.tags) ? r.tags.join(' ') : String(r.tags || '')}`.normalize('NFKC').toLowerCase()
export function categoryMatches(reference, category) {
  if(reference.libraryCategoryId===category.id&&reference.categoryAssignment==='user')return true
  const content = text(reference)
  return category.terms.some(term => /^[a-z ]+$/.test(term) ? new RegExp(`\\b${term}\\b`,'i').test(content) : content.includes(term.toLowerCase()))
}
export function referenceCategoryIds(reference) { return LIBRARY_CATEGORIES.filter(c => categoryMatches(reference,c)).map(c=>c.id) }
export function libraryStructureTags(reference) {
  const content = text(reference), tags = []
  if (/비교|전후|before.{0,12}after|\bvs\b|比較|ビフォー/.test(content)) tags.push('비포애프터형')
  if (/꿀팁|추천|\btips?\b|\btop\b|おすすめ|コツ/.test(content)) tags.push('정보제공형')
  if (/방법|만들기|레시피|\bhow to\b|\brecipe\b|解決|作り方/.test(content)) tags.push('문제해결형')
  if (/일상|브이로그|\bvlog\b|\bstory\b|日常/.test(content)) tags.push('스토리텔링형')
  return tags
}
export const LIBRARY_DEFAULTS = { enabled:true,countries:['KR','JP','US'],platforms:['YouTube','Instagram','TikTok'],minViews:500000,weeklyDays:7,metricHours:24,maxSearchesPerDay:30,maxPerCategory:500 }
export function categoryLibraryView(records,query={},now=Date.now()) {
  let items=records.filter(r=>(!query.platform||r.platform===query.platform)&&(!query.country||r.country===query.country)&&(!query.structure||(r.structureTags||libraryStructureTags(r)).includes(query.structure))&&(!query.q||text(r).includes(String(query.q).slice(0,80).toLowerCase())))
  items=items.map(r=>({...r,metricsStale:!Number.isFinite(Date.parse(r.viewsAsOf||r.collectedAt))||now-Date.parse(r.viewsAsOf||r.collectedAt)>30*86400000,structureTags:libraryStructureTags(r)})).sort((a,b)=>query.sort==='newest'?Date.parse(b.firstSavedAt||b.collectedAt)-Date.parse(a.firstSavedAt||a.collectedAt):b.views-a.views)
  const total=items.length,page=Math.max(1,Math.min(Math.ceil(total/20)||1,Math.floor(Number(query.page))||1))
  return {items:items.slice((page-1)*20,page*20),total,page,pageSize:20}
}

// A team-wide catalog only carries public video metadata, never campaign-private notes or IDs.
export function publicLibraryReference(raw={}) {
 const keys=['url','title','description','tags','thumbnailUrl','platform','country','countryBasis','countrySource','views','duration','channel','channelTitle','likes','comments','shares','saves','publishedAt','collectedAt','checked','sourceCollectedAtIso','viewsAsOf','source','sourceProvider','firstSavedAt','libraryCategoryId','categoryAssignment']
 return Object.fromEntries(keys.filter(k=>raw[k]!==undefined).map(k=>[k,raw[k]]))
}
