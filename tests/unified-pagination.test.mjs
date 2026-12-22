import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { mergeProductionPage, hasMoreProductionPages } from '../shared/integratedWorkspace.js'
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
    const bad=await fetch(base+'/unified/workspace?brandId=1&draftCursor=100%3A10%26admin%3Dtrue')
    assert.equal(bad.status,422);assert.equal(calls.length,0)
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
})
