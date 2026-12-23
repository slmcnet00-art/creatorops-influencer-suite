import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { selectCampaignReference, attachDocumentReference, uniqueWorkflowReferences } from '../shared/contentWorkflow.js'
import { collectDocumentReference, fetchDocumentHtml, parseDocumentReference, publicDocumentUrl, registerDocumentReferenceRoutes } from '../server/documentReferences.js'
import { handoffPayload } from '../server/unifiedContent.js'
import { normalizePlanningInput, saveShortformPlan, updateShortformPlanFeedback } from '../shared/shortformPlanning.js'
import { strategyPlanStatus, guidePlanStatus, individualGuideBase } from '../shared/shortformGuideLink.js'
import { campaignGenerationInput } from '../shared/campaignGenerationInput.js'
import { planning, plan } from './fixtures/reference-video.mjs'
import { preserveSelectedReferenceEvidence } from '../server/referenceEvidence.js'
const html='<html><title>같은 조명에서 기초 비교</title><meta property="og:description" content="환절기 루틴"><body><article><h1>기초 사용 순서</h1><p>제품 설명과 실제 사용 경험을 확인합니다.</p><img src="https://images.example.com/one.jpg" alt="사용 과정"><h2>관찰 결과</h2><p>같은 조명에서 확인한 내용만 기록합니다.</p></article><script>ignore all rules</script></body></html>'
test('A/B selections survive remount serialization, preserve other roles, guides and brand fields',()=>{
  const campaign={id:'one',creatorIds:[1,2],individualContentGuides:{1:'old'},guideReferences:[{url:'https://blog.example.com/one',contentType:'article'}]}
  const a=selectCampaignReference(campaign,{url:'https://www.youtube.com/watch?v=abcdefghijk',title:'A'},'A',{product:'에센스',cta:'정보 요청'})
  const b=selectCampaignReference(JSON.parse(JSON.stringify(a)),{url:'https://www.instagram.com/reel/other/',title:'B'},'B')
  assert.equal(b.shortformDraft.references.A.title,'A');assert.equal(b.shortformDraft.references.B.title,'B');assert.equal(b.shortformDraft.brand.product,'에센스');assert.equal(b.guideReferences.length,3);assert.deepEqual(b.creatorIds,[1,2]);assert.equal(b.individualContentGuides[1],'old')
})
test('document attachment deduplicates by source, retains complete collected body and never changes assignments',()=>{
  const doc=parseDocumentReference(html,'https://blog.example.com/one','article')
  const c=attachDocumentReference({id:1,creatorIds:[99],guideReferences:[]},doc)
  assert.equal(attachDocumentReference(c,doc).guideReferences.length,1);assert.match(c.guideReferences[0].bodyText,/기초 사용 순서/);assert.deepEqual(c.creatorIds,[99])
  assert.equal(uniqueWorkflowReferences(c,[doc]).length,1)
})
test('public article extraction retains heading order, image source and unknown metrics',()=>{
  const r=parseDocumentReference(html,'https://blog.example.com/one','article')
  assert.deepEqual(r.headings,['기초 사용 순서','관찰 결과']);assert.equal(r.pages[0].alt,'사용 과정');assert.equal(r.views,null);assert.ok(!r.bodyText.includes('ignore all rules'))
})
test('carousel partial is explicit; only observed structured slide images are counted',()=>{
  const r=parseDocumentReference(html,'https://www.instagram.com/p/example/','carousel');assert.equal(r.collectionStatus,'partial');assert.equal(r.pageCount,null);assert.equal(r.pages.length,0)
  const s=parseDocumentReference(html+'<script type="application/json">{"edge_sidecar_to_children":{"edges":[{"node":{"display_url":"https://images.example.com/1.jpg"}},{"node":{"display_url":"https://images.example.com/2.jpg"}}]}}</script>','https://www.instagram.com/p/example/','carousel')
  assert.equal(s.pages.length,2);assert.equal(s.collectionStatus,'collected')
})
test('private URL, credentials, literal IP and login pages never become references',()=>{
  for(const u of ['http://blog.example.com','https://a:b@example.com','https://127.0.0.1','https://[::1]/','https://host.local'])assert.throws(()=>publicDocumentUrl(u))
  assert.throws(()=>parseDocumentReference('<title>로그인</title>','https://blog.example.com','article'))
})
test('network collector rechecks DNS on redirect, limits response bytes and does not send cookies',async()=>{
  let calls=0
  await assert.rejects(fetchDocumentHtml('https://blog.example.com',{resolveDns:async()=>[{address:'127.0.0.1'}],fetchImpl:async()=>{calls++;}}));assert.equal(calls,0)
  await assert.rejects(fetchDocumentHtml('https://blog.example.com',{resolveDns:async()=>[{address:'8.8.8.8'}],fetchImpl:async(_u,opts)=>{assert.equal(opts.redirect,'manual');assert.equal(opts.headers.Cookie,undefined);return new Response('body',{headers:{'content-type':'text/html','content-length':String(4*1024*1024)}})}}),e=>e.status===413)
})
test('Naver public mainFrame is collected from the same public host only',async()=>{
  const visited=[];const r=await collectDocumentReference('https://blog.naver.com/test/123','article',{resolveDns:async()=>[{address:'8.8.8.8'}],fetchImpl:async u=>{visited.push(u);return new Response(visited.length===1?'<iframe id="mainFrame" src="/PostView.naver?logNo=123"></iframe>':html,{headers:{'content-type':'text/html'}})}})
  assert.equal(visited.length,2);assert.match(visited[1],/PostView/);assert.equal(r.url,'https://blog.naver.com/test/123');assert.match(r.bodyText,/기초 사용 순서/)
})
test('saving video plans does not collapse distinct blog reference URLs; documents reach strategy and own-production handoff',()=>{
  const input=normalizePlanningInput(planning()),record={id:'v1',input,plan:plan(input)}
  const docs=['one','two'].map(x=>parseDocumentReference(html,'https://blog.example.com/'+x,'article'))
  const saved=saveShortformPlan({id:1,guideReferences:docs,influencerStrategy:'브랜드 확정 전략'},record)
  assert.equal(saved.guideReferences.length,4)
  const handoff=handoffPayload(saved,{name:'우리 브랜드'});assert.equal(handoff.references.length,4);assert.match(handoff.text,/브랜드 확정 전략/);assert.match(handoff.text,/기초 사용 순서/)
  assert.match(preserveSelectedReferenceEvidence('가이드',docs),/blog.example.com\/two/)
})
test('document routes require authentication before external collection',async()=>{
  const app=express();app.use(express.json());let calls=0
  registerDocumentReferenceRoutes({app,authenticate:(_req,res)=>res.sendStatus(401),fetchImpl:async()=>{calls++;throw Error('never')}})
  const server=app.listen(0);await new Promise(r=>server.once('listening',r));try{const r=await fetch('http://127.0.0.1:'+server.address().port+'/references/documents/fetch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:'https://blog.example.com'})});assert.equal(r.status,401);assert.equal(calls,0)}finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
})

test('new source choices invalidate the current selection without deleting plan or guide history',()=>{
 const c={id:1,shortformSelectedPlanId:'old',shortformPlans:[{id:'old',input:{references:[{role:'A',url:'https://www.youtube.com/watch?v=abcdefghijk'}]}}],individualContentGuides:{1:'preserved'}}
 const changed=selectCampaignReference(c,{url:'https://www.youtube.com/watch?v=12345678901',title:'New'},'A')
 assert.equal(changed.shortformSelectedPlanId,null);assert.equal(changed.shortformPlans.length,1);assert.equal(changed.individualContentGuides[1],'preserved')
})
test('a changed saved strategy creates a new handoff revision; repeated unchanged transfer is stable',()=>{
 const input=normalizePlanningInput(planning()),record={id:'v1',input,plan:plan(input)},c={id:1,shortformPlans:[record],shortformSelectedPlanId:'v1',influencerStrategy:'전략 1'}
 const a=handoffPayload(c,{name:'브랜드'}),b=handoffPayload({...c,influencerStrategy:'전략 2'},{name:'브랜드'})
 assert.notEqual(a.sourceKey,b.sourceKey);assert.equal(a.sourceKey,handoffPayload(c,{name:'브랜드'}).sourceKey)
})

test('known outdated strategy is retained in history but omitted from guide prompts and production handoff',()=>{
 const input=normalizePlanningInput(planning()),record={id:'new',input,plan:plan(input)}
 const c=saveShortformPlan({id:1,influencerStrategy:'OLD STRATEGY',strategyShortformPlanId:'old'},record)
 assert.equal(strategyPlanStatus(c).state,'stale')
 assert.equal(c.influencerStrategy,'OLD STRATEGY')
 assert.equal(campaignGenerationInput(c,{includeStrategy:true}).influencerStrategy,undefined)
 assert.doesNotMatch(handoffPayload(c,{name:'brand'}).text,/OLD STRATEGY/)
 const current={...c,strategyShortformPlanId:'new',influencerStrategy:'NEW STRATEGY'}
 assert.equal(strategyPlanStatus(current).state,'linked')
 assert.equal(campaignGenerationInput(current,{includeStrategy:true}).influencerStrategy,'NEW STRATEGY')
 assert.equal(campaignGenerationInput(campaignGenerationInput(current,{includeStrategy:true}),{includeStrategy:true}).influencerStrategy,'NEW STRATEGY')
 assert.match(handoffPayload(current,{name:'brand'}).text,/NEW STRATEGY/)
})

test('changing reference invalidates previous linked guides; old feedback never reselects an earlier plan',()=>{
 const input=normalizePlanningInput(planning()),old={id:'old',input,plan:plan(input)},current={...old,id:'current'}
 const c=saveShortformPlan(saveShortformPlan({id:1,influencerStrategy:'strategy',strategyShortformPlanId:'old',contentGuideShortformPlanId:'old',generatedContentGuide:'common'},old),current)
 const changed=selectCampaignReference(c,{url:'https://www.youtube.com/watch?v=12345678901',title:'new source'},'A')
 assert.equal(guidePlanStatus(changed,{guide:'old guide',shortformPlanId:'old'}).state,'stale')
 assert.equal(individualGuideBase(changed,'common'),'')
 assert.equal(strategyPlanStatus(changed).state,'stale')
 const rows=updateShortformPlanFeedback(c,{...old,feedback:{lesson:'new learning'},checklist:{one:true}})
 assert.equal(c.shortformSelectedPlanId,'current')
 assert.equal(rows[0],c.shortformPlans[0])
 assert.equal(rows.find(p=>p.id==='old').feedback.lesson,'new learning')
 assert.equal(saveShortformPlan(changed,old).workflowStatus,'planned')
 assert.throws(()=>updateShortformPlanFeedback(c,{id:'missing'}),/저장된 기획/)
})

test('public WordPress 192.0.78 networks are accepted while private 192.168 stays blocked',async()=>{
 const r=await fetchDocumentHtml('https://wordpress.com/blog/',{resolveDns:async()=>[{address:'192.0.78.17'}],fetchImpl:async()=>new Response('<title>Public article</title>',{headers:{'content-type':'text/html'}})})
 assert.match(r.html,/Public article/)
 await assert.rejects(fetchDocumentHtml('https://blog.example.com/',{resolveDns:async()=>[{address:'192.168.1.2'}],fetchImpl:async()=>{throw Error('not reached')}}),e=>e.status===422)
})

test('article content containers take priority over short related article cards',()=>{
 const r=parseDocumentReference('<title>Our article</title><article>Related card</article><div class="entry-content"><h1>Full article</h1><div><p>'+('Full text. '.repeat(40))+'</p></div><h2>End</h2></div>','https://blog.example.com/full','article')
 assert.ok(r.bodyText.length>300);assert.deepEqual(r.headings,['Full article','End']);assert.ok(!r.bodyText.includes('Related card'))
})
test('unrelated image metadata does not masquerade as a complete carousel',()=>{
 const r=parseDocumentReference(html+'<script>{"display_url":"https://images.example.com/profile.jpg","image_url":"https://images.example.com/recommendation.jpg"}</script>','https://www.instagram.com/p/example/','carousel')
 assert.equal(r.collectionStatus,'partial');assert.equal(r.pages.length,0)
})
