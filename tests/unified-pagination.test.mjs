import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { mergeProductionPage, hasMoreProductionPages, productionBoard, productionPostMetrics, productionQueryState } from '../shared/integratedWorkspace.js'
import { createUnifiedContent } from '../server/unifiedContent.js'
import { seal } from '../server/integrationStore.js'

test('continuation appends results once and preserves the pinned plan and post lists',()=>{
  const first={brandId:5,page:1,plans:[{itemId:10,sourceKey:'c:v'}],posts:[{id:'published'}],references:[],derivatives:[{id:'draft:1',status:'old'}]}
  const next={...first,posts:[],derivatives:[{id:'draft:1',status:'updated'},{id:'draft:2'}],nextDraftCursor:null}
  const merged=mergeProductionPage(first,next)
  assert.deepEqual(merged.derivatives,[{id:'draft:1',status:'updated'},{id:'draft:2'}])
  assert.deepEqual(merged.posts,first.posts)
  assert.equal(merged.nextDraftCursor,null)
  assert.equal(first.derivatives[0].status,'old')
  for(const changed of [{brandId:6},{page:2},{plans:[{itemId:11,sourceKey:'c:v'}]},{plans:[{itemId:10,sourceKey:'different'}]}]) assert.throws(()=>mergeProductionPage(first,{...next,...changed}),/범위가 바뀌/)
  assert.throws(()=>mergeProductionPage({...first,plans:[{itemId:1,sourceKey:'a|2:b'}]},{...next,plans:[{itemId:1,sourceKey:'a'},{itemId:2,sourceKey:'b'}]}),/범위가 바뀌/)
})

test('explicit has-more flags prevent phantom next pages and retain legacy compatibility',()=>{
  assert.equal(hasMoreProductionPages({plans:Array(20).fill({}),hasMorePlans:false,hasMorePosts:false}),false)
  assert.equal(hasMoreProductionPages({hasMorePlans:false,hasMorePosts:true}),true)
  assert.equal(hasMoreProductionPages({hasMorePlans:true,hasMorePosts:false}),true)
  assert.equal(hasMoreProductionPages({plans:Array(20).fill({})}),true)
})

test('post continuation is independent of the loaded drafts and cannot cross campaign scopes',()=>{
  const current={brandId:1,campaignId:'c',page:1,plans:[{itemId:1,sourceKey:'c:v'}],derivatives:[{id:'draft'}],posts:[{id:'1:youtube',metrics:{views:0}}],nextDraftCursor:'100:1',nextPostCursor:'50:1'}
  const next={...current,derivatives:[],posts:[{id:'1:youtube',metrics:{views:5}},{id:'2:youtube'}],nextPostCursor:null,nextDraftCursor:'new'}
  const merged=mergeProductionPage(current,next,'posts')
  assert.equal(merged.posts.length,2)
  assert.equal(merged.posts[0].metrics.views,5)
  assert.deepEqual(merged.derivatives,current.derivatives)
  assert.equal(merged.nextDraftCursor,'100:1')
  assert.equal(merged.nextPostCursor,null)
  assert.throws(()=>mergeProductionPage(current,{...next,campaignId:'other'},'posts'),/범위가 바뀌/)
  assert.equal(mergeProductionPage(current,{...next,derivatives:[{id:'next-draft'}]}).nextPostCursor,'50:1')
})

test('campaign changes hide old rows and cursors and start the next campaign on page one',()=>{
  const loaded={_campaignScope:'a',posts:[{id:1}]},paging={scope:'a',page:4},continuation={scope:'a',cursor:'100:1'}
  assert.deepEqual(productionQueryState('a',loaded,paging,continuation),{remote:loaded,page:4,continuation})
  assert.deepEqual(productionQueryState('b',loaded,paging,continuation),{remote:null,page:1,continuation:null})
  assert.deepEqual(productionQueryState('a',{_campaignScope:'b'},{scope:'b',page:1},{scope:'b',cursor:'50:2'}),{remote:null,page:1,continuation:null})
})

test('verified post lineage can identify a campaign without loading its old source draft',()=>{
  const rows=productionBoard({plans:[],derivatives:[],posts:[{id:1,itemId:999,sourceKey:'c:v',sourcePlanItemId:10,status:'done'},{id:2,itemId:999,sourceKey:'cc:v',status:'done'}]},'c').flatMap(group=>group.rows)
  assert.deepEqual(rows.map(row=>row.id),[1])
  assert.equal(rows[0].sourceLabel,'원본 기획 #10')
  assert.deepEqual(productionPostMetrics({metrics:{views:0,like_count:5,comments:null}}),[{label:'조회수',value:0},{label:'좋아요',value:5},{label:'댓글',value:null}])
  assert.equal(productionPostMetrics({metrics:{views:Infinity,view_count:3,likes:-1}})[0].value,3)
})

test('workspace bridge forwards only a validated cursor after brand authorization',async()=>{
  const app=express(),calls=[],env={LLM_OPS_ENCRYPTION_KEY:Buffer.alloc(32,5).toString('base64')}
  const q={select(){return this},eq(){return this},order(){return this},async limit(){return{data:[{id:1,metadata:{encryptedConnection:seal({code:'fixture-only'},env)}}]}}}
  createUnifiedContent({app,env,workspaceId:'one',authenticate:(req,_res,next)=>{req.workspaceUser={id:'actor',role:'Marketer'};next()},authorizeBrand:async()=>{},getClient:()=>({from:()=>q}),fetchImpl:async(url)=>{calls.push(url);return new Response(JSON.stringify(url.endsWith('/status')?{brandId:5}:{page:1,plans:[],nextDraftCursor:null}))}})
  app.use((e,_req,res,_next)=>res.status(e.status||500).json({message:e.message}))
  const server=app.listen(0);await new Promise(r=>server.once('listening',r))
  try{
    const base='http://127.0.0.1:'+server.address().port
    const good=await fetch(base+'/unified/workspace?brandId=1&draftCursor=100%3A10%2C9')
    assert.equal(good.status,200)
    assert.ok(calls.some(url=>url.endsWith('workspace?page=1&draftCursor=100%3A10%2C9')))
    calls.length=0
    assert.equal((await fetch(base+'/unified/workspace?brandId=1&campaignId=c%25&postCursor=100%3A10')).status,200)
    assert.ok(calls.some(url=>url.endsWith('workspace?page=1&campaignId=c%25&postCursor=100%3A10')))
    calls.length=0
    const bad=await fetch(base+'/unified/workspace?brandId=1&draftCursor=100%3A10%26admin%3Dtrue')
    assert.equal(bad.status,422);assert.equal(calls.length,0)
    for (const query of ['campaignId=%00','postCursor=100%3A10','campaignId=c&draftCursor=100%3A10&postCursor=100%3A10']) assert.equal((await fetch(base+'/unified/workspace?brandId=1&'+query)).status,422)
    assert.equal(calls.length,0)
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
})
