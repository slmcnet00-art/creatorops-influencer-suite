import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
const fail = (status, message) => Object.assign(new Error(message), { status })
const MAX_BYTES = 3 * 1024 * 1024
export function publicDocumentUrl(value) {
  let u
  try { u = new URL(value) } catch { throw fail(422, '공개 HTTPS 원본 주소를 입력해주세요.') }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || isIP(u.hostname.replaceAll('[','').replaceAll(']','')) || !u.hostname.includes('.') || /(^|\.)(localhost|local|internal|test|invalid)$/.test(u.hostname)) throw fail(422, '공개 HTTPS 원본 주소를 입력해주세요.')
  u.hash = ''; return u.href
}
function publicIp(ip) {
  if (isIP(ip) === 4) { const [a,b,c] = ip.split('.').map(Number); return !(a===0||a===10||a===127||a>=224||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&b===168)||(a===192&&b===0&&c===0)||(a===100&&b>=64&&b<=127)||(a===198&&[18,19].includes(b))) }
  return isIP(ip)===6 && !/^(::|fc|fd|fe[89ab]|ff|2001:db8)/i.test(ip)
}
export async function fetchDocumentHtml(value, { fetchImpl=fetch, resolveDns=lookup }={}) {
  let url=publicDocumentUrl(value)
  for(let i=0;i<4;i++) {
    const addresses=await resolveDns(new URL(url).hostname,{all:true})
    if(!addresses.length||addresses.some(a=>!publicIp(a.address)))throw fail(422,'내부 네트워크 주소는 수집할 수 없습니다.')
    const r=await fetchImpl(url,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Accept:'text/html,application/xhtml+xml','User-Agent':'CreatorOpsReferenceCollector/1.0'}})
    if([301,302,303,307,308].includes(r.status)){await r.body?.cancel();const next=r.headers.get('location');if(!next)throw fail(502,'원본 이동 주소를 확인할 수 없습니다.');url=publicDocumentUrl(new URL(next,url).href);continue}
    if(!r.ok){await r.body?.cancel();throw fail(r.status===429?429:422,'원본이 비공개이거나 접근이 제한되어 수집하지 않았습니다.')}
    if(!/text\/html|application\/xhtml\+xml/i.test(r.headers.get('content-type')||'')){await r.body?.cancel();throw fail(422,'공개 HTML 글·게시물 주소를 입력해주세요.')}
    if(Number(r.headers.get('content-length'))>MAX_BYTES){await r.body?.cancel();throw fail(413,'원본 문서가 3MB를 초과합니다.')}
    const chunks=[];let size=0;const reader=r.body?.getReader();if(!reader)throw fail(422,'읽을 수 있는 본문이 없습니다.')
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BYTES)throw fail(413,'원본 문서가 3MB를 초과합니다.');chunks.push(Buffer.from(value))}}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
    return {url,html:Buffer.concat(chunks).toString('utf8')}
  }
  throw fail(422,'원본 문서의 이동 횟수가 너무 많습니다.')
}
const decode = s => String(s||'').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#(?:39|x27);/gi,"'").replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&nbsp;/gi,' ').replace(/&#(\d+);/g,(_,n)=>Number(n)<0x110000?String.fromCodePoint(Number(n)):'')
const text = s => decode(String(s||'').replace(/<(script|style|nav|header|footer|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<\/?(?:p|div|section|br|h[1-6]|li)\b[^>]*>/gi,'\n').replace(/<[^>]+>/g,' ')).replace(/[ \t]+/g,' ').replace(/\n\s*\n/g,'\n').trim()
function meta(html,key){const tags=html.match(/<meta\b[^>]*>/gi)||[];for(const tag of tags){const name=tag.match(/(?:property|name)\s*=\s*["']([^"']+)/i)?.[1];if(name===key)return decode(tag.match(/content\s*=\s*["']([^"']*)/i)?.[1])}return ''}
function articleHtml(html) {
  const candidates=[...html.matchAll(/<(article|main)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(m=>m[2])
  const containers=/<(div|section)\b[^>]*(?:class|id)=["'][^"']*(?:entry-content|post-content|article-content|se-main-container|tt_article_useless_p_margin|postViewArea)[^"']*["'][^>]*>/gi
  for(const start of html.matchAll(containers)) {
    const tag=start[1],tokens=new RegExp('</?'+tag+'\\b[^>]*>','gi');tokens.lastIndex=start.index+start[0].length;let depth=1,match
    while((match=tokens.exec(html))){depth+=match[0].startsWith('</')?-1:1;if(!depth){candidates.push(html.slice(start.index+start[0].length,match.index));break}}
  }
  return candidates.sort((a,b)=>text(b).length-text(a).length)[0]||html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1]||html
}
function carouselSlides(html) {
  const slides=[]
  for(const marker of html.matchAll(/"(?:edge_sidecar_to_children|carousel_media)"\s*:\s*(\[|\{)/g)) {
    const start=marker.index+marker[0].length-1;let depth=0,quoted=false,escaped=false
    for(let i=start;i<html.length;i++) {
      const c=html[i]
      if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue}
      if(c==='"'){quoted=true;continue}
      if(c==='['||c==='{')depth++;if(c===']'||c==='}')depth--
      if(depth===0){try{const data=JSON.parse(html.slice(start,i+1)),nodes=Array.isArray(data)?data:(data.edges||[]).map(e=>e.node);for(const node of nodes){const url=node.display_url||node.image_versions2?.candidates?.[0]?.url;if(url)slides.push({url,alt:node.accessibility_caption||''})}}catch{/* Missing structured data remains partial. */}break}
    }
    if(slides.length>=20)break
  }
  return slides.slice(0,20)
}
export function parseDocumentReference(html, url, kind='article', now=new Date().toISOString()) {
  url=publicDocumentUrl(url)
  if(!['article','carousel','image'].includes(kind))throw fail(422,'글·카드뉴스·이미지 형식을 선택해주세요.')
  const title=meta(html,'og:title')||text(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1])
  if(!title||/^(?:login|log in|sign in|로그인|접근 제한)|^(?:instagram|tiktok|facebook)$/i.test(title))throw fail(422,'로그인·접근 제한 페이지는 레퍼런스로 저장하지 않습니다.')
  const article=articleHtml(html)
  const fullBody=text(article), body=fullBody.slice(0,24000)
  const headings=[...article.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)].map(m=>text(m[1])).filter(Boolean).slice(0,30)
  const images=[]; const seen=new Set()
  const add=(src,alt='')=>{try{const u=new URL(decode(src).replace(/\\u0026/g,'&').replace(/\\\//g,'/'),url);if(u.protocol!=='https:'||u.username||u.password||seen.has(u.href))return;seen.add(u.href);images.push({index:images.length+1,url:u.href,alt:text(alt).slice(0,500)})}catch{/* Ignore invalid images. */}}
  // Only parse structured carousel media as slides; a page's unrelated thumbnails are not slides.
  if(kind==='carousel')for(const slide of carouselSlides(html))add(slide.url,slide.alt)
  if(kind!=='carousel')for(const m of article.matchAll(/<img\b[^>]*>/gi)){const src=m[0].match(/(?:data-src|src)\s*=\s*["']([^"']+)/i)?.[1],alt=m[0].match(/alt\s*=\s*["']([^"']*)/i)?.[1];if(src)add(src,alt);if(images.length>=20)break}
  const cover=meta(html,'og:image'); const warnings=[]
  if(fullBody.length>24000)warnings.push('본문 24,000자까지 발췌해 수집했습니다. 전체 내용은 원본에서 확인해주세요.')
  if(kind==='carousel'&&images.length<2)warnings.push('공개 원본에서 여러 장을 확인하지 못했습니다. 표지와 공개 설명만 수집했으며 전체 카드뉴스 수집 완료가 아닙니다.')
  if(!body||body.length<100)warnings.push('본문이 짧거나 공개 본문 확인이 제한됩니다. 원본을 확인한 뒤 내용을 보완해주세요.')
  const description=meta(html,'og:description')||meta(html,'description')
  return {id:'document:'+encodeURIComponent(url),url,title:title.slice(0,300),contentType:kind,mediaType:kind==='article'?'글':kind==='carousel'?'카드뉴스':'이미지',platform:new URL(url).hostname.includes('instagram.com')?'Instagram':new URL(url).hostname.includes('naver.com')?'Naver Blog':'Web',thumbnailUrl:cover.startsWith('https:')?cover:'',description,bodyText:body,headings,pages:images.slice(0,20),pageCount:kind==='carousel'&&images.length<2?null:images.length,collectionStatus:(kind==='carousel'&&images.length<2)||fullBody.length>24000?'partial':'collected',bodyTruncated:fullBody.length>24000,views:null,likes:null,comments:null,shares:null,saves:null,collectedAt:now,checkedAt:now,source:'공개 원본 HTML · 전체 지표 미확인',referenceKind:'content',warnings}
}
export async function collectDocumentReference(url,kind,options={}) {
  let source=await fetchDocumentHtml(url,options)
  // Naver's public desktop wrapper exposes the article in a same-domain mainFrame.
  if(new URL(source.url).hostname==='blog.naver.com') {
    const frame=source.html.match(/<iframe\b[^>]*\bid=["']mainFrame["'][^>]*src=["']([^"']+)/i)?.[1]||source.html.match(/<iframe\b[^>]*src=["']([^"']+)["'][^>]*\bid=["']mainFrame["']/i)?.[1]
    if(frame){const nested=new URL(decode(frame),source.url);if(nested.hostname==='blog.naver.com')source=await fetchDocumentHtml(nested.href,options)}
  }
  return {...parseDocumentReference(source.html,source.url,kind),url:publicDocumentUrl(url)}
}

export function registerDocumentReferenceRoutes({app,authenticate,fetchImpl=fetch,env=process.env}) {
  app.use('/references/documents',authenticate)
  app.post('/references/documents/fetch',async(req,res,next)=>{try{const reference=await collectDocumentReference(req.body?.url,req.body?.contentType,{fetchImpl});res.set('Cache-Control','no-store').json({data:{reference}})}catch(e){next(e)}})
  app.post('/references/documents/search',async(req,res,next)=>{try{
    const query=String(req.body?.query||'').trim(),kind=req.body?.contentType||'article'
    if(!query||query.length>150||!['article','image','carousel'].includes(kind))throw fail(422,'검색어와 글·카드뉴스 형식을 확인해주세요.')
    if(!env.BRAVE_SEARCH_API_KEY)throw fail(503,'공개 웹 검색 공급원이 연결되지 않았습니다. 원본 URL 수집을 사용할 수 있습니다.')
    const q=kind==='article'?`${query} (site:blog.naver.com OR site:tistory.com OR site:medium.com)`:`${query} 카드뉴스 site:instagram.com/p/`
    const r=await fetchImpl('https://api.search.brave.com/res/v1/web/search?'+new URLSearchParams({q,count:'10',country:'ALL'}),{signal:AbortSignal.timeout(15000),headers:{'X-Subscription-Token':env.BRAVE_SEARCH_API_KEY,Accept:'application/json'}})
    if(!r.ok){await r.body?.cancel();throw fail(r.status===429?429:502,'공개 웹 검색 응답을 확인해주세요.')}
    const data=await r.json();const results=(data.web?.results||[]).flatMap(row=>{try{return[{url:publicDocumentUrl(row.url),title:String(row.title||'').slice(0,300),description:String(row.description||'').slice(0,1000),contentType:kind,source:'공개 검색 후보 · 본문 수집 전'}]}catch{return[]}}).slice(0,10)
    res.set('Cache-Control','no-store').json({data:{results}})
  }catch(e){next(e)}})
}
