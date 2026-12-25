import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { handoffPayload, connectionScope, createUnifiedContent, CONTENTFLOW_ORIGIN } from '../server/unifiedContent.js'
import { planning, plan } from './fixtures/reference-video.mjs'
import { seal } from '../server/integrationStore.js'
import { normalizePlanningInput } from '../shared/shortformPlanning.js'
import { applyUnifiedBrandBrief } from '../shared/unifiedBrand.js'

test('brand edits retain current attachments, IDs and platform defaults despite an old form snapshot',()=>{
  const original={id:1,name:'brand',brief:{product:'old',learningMaterials:[{id:'recent-upload'}],platforms:['YouTube'],minFollowers:1000}}
  const edited=applyUnifiedBrandBrief(original,{product:'new',learningMaterials:[],platforms:[],id:999})
  assert.equal(edited.id,1);assert.equal(edited.brief.product,'new');assert.deepEqual(edited.brief.learningMaterials,original.brief.learningMaterials);assert.deepEqual(edited.brief.platforms,['YouTube']);assert.equal(edited.brief.minFollowers,1000)
})

test('shared handoff preserves the selected version, A/B and confirmed conditions without private data', () => {
  const input = normalizePlanningInput(planning()), record = { id:'version3', input, plan:plan(input) }
  const campaign = { id:'campaign1', shortformPlans:[record], shortformSelectedPlanId:record.id, contacts:['secret-contact'] }
  const payload = handoffPayload(campaign,{name:'브랜드',brief:{},apiKey:'secret-key'})
  assert.match(payload.sourceKey,/^campaign1:version3:wf2:[a-f0-9]{12}$/); assert.equal(payload.references.length,2)
  assert.ok(payload.text.includes(input.brand.mustKeep)); assert.equal(payload.brand.confirmedHook,input.brand.confirmedHook)
  assert.ok(!JSON.stringify(payload).includes('secret-contact')); assert.ok(!JSON.stringify(payload).includes('secret-key'))
  assert.throws(()=>handoffPayload({id:1},{name:'x'}),e=>e.status===422)
  // A plan made with one reference, or none, is handed over as it is.
  for (const kept of [1,0]) { const record=campaign.shortformPlans[0], one={...campaign,guideReferences:[],shortformPlans:[{...record,input:{...record.input,references:record.input.references.slice(0,kept)}}]}; assert.equal(handoffPayload(one,{name:'브랜드',brief:{}}).references.length,kept) }
})
test('connection binding separates workspace, brand and exact authenticated actor',()=>{
  assert.match(connectionScope('workspace',1,'actor'),/^[a-f0-9]{64}$/)
  assert.notEqual(connectionScope('workspace',1,'actor'),connectionScope('workspace',2,'actor'))
  assert.notEqual(connectionScope('workspace',1,'actor'),connectionScope('workspace',1,'other'))
})

test('handoff keeps execution settings and evidence without choosing a reference country or platform',()=>{
  const input=normalizePlanningInput({...planning(),goal:'mixed',duration:90,brand:{...planning().brand,proof:'실측 자료 확인 필요'}})
  const record={id:'v-settings',input,plan:plan(input)}
  const campaign={id:'settings',shortformPlans:[record],shortformSelectedPlanId:record.id,preferredPlatforms:'YouTube, Instagram',outputLanguage:'ja'}
  const brand={name:'brand',brief:{platforms:['TikTok']}}
  const payload=handoffPayload(campaign,brand)
  assert.deepEqual(payload.execution,{durationSeconds:90,objective:'mixed',platforms:['youtube','instagram'],language:'ja'})
  assert.equal(payload.brand.evidence,'실측 자료 확인 필요')
  assert.notEqual(payload.sourceKey,handoffPayload({...campaign,outputLanguage:'en'},brand).sourceKey)
  assert.deepEqual(handoffPayload({...campaign,preferredPlatforms:''},brand).execution.platforms,['tiktok'])
  const unknown=handoffPayload({...campaign,preferredPlatforms:'알 수 없는 플랫폼',outputLanguage:''},brand).execution
  assert.deepEqual(unknown.platforms,[]);assert.equal(unknown.language,undefined)
  assert.deepEqual(handoffPayload({...campaign,preferredPlatforms:'constructor, __proto__'},brand).execution.platforms,[])
  assert.throws(()=>handoffPayload({...campaign,shortformPlans:[{...record,input:{...input,duration:0}}]},brand),e=>e.status===422)
})
test('bridge requires login, authorizes source brand before calls, and never follows user-provided origins',async()=>{
  const app=express();app.use(express.json());let paid=0,scopes=0
  createUnifiedContent({app,authenticate:(req,res,next)=>{if(req.headers.authorization!=='Bearer fixture')return res.sendStatus(401);req.workspaceUser={id:'actor',role:'Marketer'};next()},getClient:()=>null,workspaceId:'one',authorizeBrand:async()=>{scopes++;throw Object.assign(Error('Denied'),{status:403})},fetchImpl:async()=>{paid++;throw Error('not called')}})
  app.use((e,_req,res,_next)=>res.status(e.status||500).json({message:e.message}))
  const server=app.listen(0);await new Promise(r=>server.once('listening',r));const url='http://127.0.0.1:'+server.address().port
  try{assert.equal((await fetch(url+'/unified/workspace?brandId=1')).status,401)
    assert.equal((await fetch(url+'/unified/workspace?brandId=1',{headers:{Authorization:'Bearer fixture'}})).status,403)
    assert.equal(scopes,1);assert.equal(paid,0);assert.equal(CONTENTFLOW_ORIGIN,'https://contentbot-ep3b.onrender.com')
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
})
test('connection credentials must be encrypted by the existing vault',()=>{
  assert.throws(()=>seal({code:'not-for-browser'},{}),/not configured/)
  const encrypted=seal({code:'not-for-browser'},{LLM_OPS_ENCRYPTION_KEY:Buffer.alloc(32,4).toString('base64')})
  assert.ok(!JSON.stringify(encrypted).includes('not-for-browser'))
})

test('connected handoff reads the saved campaign version and keeps credentials server-only',async()=>{
  const app=express();app.use(express.json())
  const env={LLM_OPS_ENCRYPTION_KEY:Buffer.alloc(32,5).toString('base64')}, code='cfu_'+'a'.repeat(43), calls=[]
  const input=normalizePlanningInput(planning()),record={id:'saved-v3',input,plan:plan(input)}
  const campaign={id:'one',shortformPlans:[record],shortformSelectedPlanId:record.id}
  const q={select(){return this},eq(){return this},order(){return this},async limit(){return{data:[{id:1,metadata:{encryptedConnection:seal({code},env)}}],error:null}}}
  createUnifiedContent({app,env,workspaceId:'workspace',authenticate:(req,_res,next)=>{req.workspaceUser={id:'editor',role:'Marketer'};next()},getClient:()=>({from:()=>q}),authorizeBrand:async()=>({brand:{name:'brand'},campaigns:[campaign]}),fetchImpl:async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({data:{id:'transfer1',title:'saved'},reused:true}))}})
  app.use((e,_req,res,_next)=>res.status(e.status||500).json({message:e.message}))
  const server=app.listen(0);await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port
  try{
    const stale=await fetch(base+'/unified/plans/dispatch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({brandId:1,campaignId:'one',planId:'old'})})
    assert.equal(stale.status,409);assert.equal(calls.length,0)
    const r=await fetch(base+'/unified/plans/dispatch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({brandId:1,campaignId:'one',planId:record.id,text:'client-forged-plan'})})
    assert.equal(r.status,200);assert.equal((await r.json()).reused,true)
    const body=JSON.parse(calls[0].options.body);assert.ok(!body.text.includes('client-forged-plan'));assert.equal(body.brand.differentiator,input.brand.difference)
    assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].options.headers.Authorization,'Bearer '+code)
    assert.equal(body.planningVersion,'saved-v3');assert.equal(calls[0].url,CONTENTFLOW_ORIGIN+'/unified/bridge/plans')
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
})

test('제작 브랜드 연결은 브랜드 단위로 공유되고 연결한 팀원의 범위로 호출된다',async()=>{
  const app=express();app.use(express.json())
  const env={LLM_OPS_ENCRYPTION_KEY:Buffer.alloc(32,6).toString('base64')}, code='cfu_'+'b'.repeat(43), calls=[], filters=[], inserts=[]
  let role='Marketer'
  const q={select(){return this},eq(column,value){filters.push([column,value]);return this},order(){return this},async limit(){return{data:[{id:1,metadata:{actorId:'manager-1',encryptedConnection:seal({code},env)}}],error:null}},async insert(row){inserts.push(row);return{error:null}}}
  createUnifiedContent({app,env,workspaceId:'workspace',authenticate:(req,_res,next)=>{req.workspaceUser={id:'marketer-2',role};next()},getClient:()=>({from:()=>q}),authorizeBrand:async()=>({brand:{name:'brand'},campaigns:[]}),fetchImpl:async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({brandId:'cf',brandName:'CF 브랜드',plans:[],posts:[]}))}})
  app.use((e,_req,res,_next)=>res.status(e.status||500).json({message:e.message}))
  const server=app.listen(0);await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port
  try{
    // A teammate who never connected anything reads the brand's connection.
    const read=await fetch(base+'/unified/workspace?brandId=7')
    assert.equal(read.status,200);assert.equal((await read.json()).data.connected,true)
    assert.ok(!filters.some(([column])=>column==='metadata->>actorId'))
    for(const call of calls) assert.equal(call.options.headers['X-Workspace-Scope'],connectionScope('workspace','7','manager-1'))
    // Replacing the shared connection is for brand managers only.
    const denied=await fetch(base+'/unified/connections',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({brandId:7,code})})
    assert.equal(denied.status,403);assert.equal(inserts.length,0)
    role='Manager'
    const allowed=await fetch(base+'/unified/connections',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({brandId:7,code})})
    assert.equal(allowed.status,200);assert.equal(inserts[0].metadata.actorId,'marketer-2')
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
})

test('자체 채널 댓글·DM은 연결된 브랜드로만 조회하고, 답장은 작성 권한이 있는 팀원만 요청한다',async()=>{
  const app=express();app.use(express.json())
  const env={LLM_OPS_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64')}, code='cfu_'+'c'.repeat(43), calls=[]
  let role='Analyst', connected=true, remoteStatus=200
  const q={select(){return this},eq(){return this},order(){return this},async limit(){return{data:connected?[{id:1,metadata:{actorId:'manager-1',encryptedConnection:seal({code},env)}}]:[],error:null}}}
  createUnifiedContent({app,env,workspaceId:'workspace',authenticate:(req,_res,next)=>{req.workspaceUser={id:'member',role};next()},getClient:()=>({from:()=>q}),authorizeBrand:async()=>({brand:{name:'brand'},campaigns:[]}),fetchImpl:async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({sent:true,threads:[],replyEnabled:true}),{status:remoteStatus,headers:{'Content-Type':'application/json'}})}})
  app.use((e,_req,res,_next)=>res.status(e.status||500).json({message:e.message}))
  const server=app.listen(0);await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port
  const post=(path,body)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  try{
    const read=await fetch(base+'/unified/inbox?brandId=7&channel=dm&threadId=12')
    assert.equal(read.status,200);assert.equal((await read.json()).data.replyEnabled,true)
    assert.equal(calls[0].url,CONTENTFLOW_ORIGIN+'/unified/bridge/inbox?channel=dm&status=unresolved&threadId=12')
    assert.equal(calls[0].options.method,'GET')
    assert.equal(calls[0].options.headers['X-Workspace-Scope'],connectionScope('workspace','7','manager-1'))
    assert.equal((await fetch(base+'/unified/inbox?brandId=7&channel=email')).status,422)
    assert.equal((await fetch(base+'/unified/inbox?brandId=7&threadId=../flows')).status,422)
    // A read-only teammate cannot make the brand account speak.
    assert.equal((await post('/unified/inbox/reply',{brandId:7,threadId:12,message:'안녕하세요'})).status,403)
    assert.equal(calls.length,1)
    role='Marketer'
    assert.equal((await post('/unified/inbox/reply',{brandId:7,threadId:12,message:'  '})).status,422)
    assert.equal((await post('/unified/inbox/reply',{brandId:7,threadId:'12/reply',message:'안녕하세요'})).status,422)
    const sent=await post('/unified/inbox/reply',{brandId:7,threadId:12,message:' 안녕하세요 '})
    assert.equal(sent.status,200);assert.equal((await sent.json()).data.sent,true)
    assert.equal(calls[1].url,CONTENTFLOW_ORIGIN+'/unified/bridge/inbox/12/reply')
    assert.deepEqual(JSON.parse(calls[1].options.body),{message:'안녕하세요'})
    assert.equal((await post('/unified/inbox/status',{brandId:7,threadId:12,status:'deleted'})).status,422)
    assert.equal((await post('/unified/inbox/status',{brandId:7,threadId:12,status:'resolved'})).status,200)
    assert.equal((await fetch(base+'/unified/flows?brandId=7')).status,200)
    assert.equal(calls.at(-1).url,CONTENTFLOW_ORIGIN+'/unified/bridge/flows')
    const automated=await fetch(base+'/unified/inbox?brandId=7&channel=comment&status=automated')
    assert.equal(automated.status,200);assert.equal(calls.at(-1).url,CONTENTFLOW_ORIGIN+'/unified/bridge/inbox?channel=comment&status=automated')
    assert.equal((await fetch(base+'/unified/inbox?brandId=7&status=spam')).status,422)
    remoteStatus=404
    const gone=await post('/unified/inbox/reply',{brandId:7,threadId:99,message:'안녕하세요'})
    assert.equal(gone.status,404);assert.match((await gone.json()).message,/대화를 찾을 수 없습니다/)
    connected=false
    assert.equal((await fetch(base+'/unified/inbox?brandId=7')).status,409)
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
})
