import test from 'node:test'
import assert from 'node:assert/strict'
import { sharedPerformanceSummary, publicContentLink, performanceObservedAt } from '../shared/integratedWorkspace.js'

test('shared performance preserves campaign scope and excludes plans, drafts and unpublished work', () => {
  const remote={posts:[{id:'1:youtube',sourceKey:'c:v',status:'done',metrics:{views:0,likes:3}}, {id:'2:youtube',sourceKey:'cc:v',status:'done',metrics:{views:900}}, {id:'3:youtube',sourceKey:'c:v',status:'pending',metrics:{views:999}}],derivatives:[{id:1,status:'done',metrics:{views:9000}}]}
  const [collaboration,owned]=sharedPerformanceSummary({campaignId:'c',remote,trackedPosts:[{id:1,campaignId:'c',views:10},{id:2,campaignId:'cc',views:500}]})
  assert.equal(collaboration.count,1)
  assert.equal(collaboration.metrics.views.value,10)
  assert.equal(owned.count,1)
  assert.deepEqual(owned.metrics.views,{value:0,known:1,total:1})
  assert.equal(owned.metrics.comments.value,null)
  assert.equal(owned.metrics.likes.value,3)
})

test('duplicate content uses its newest observation, never sums snapshots or selects the largest number', () => {
  const posts=[{id:1,campaignId:'c',url:'https://youtube.com/shorts/abcdefghijk',views:100,likes:20,sourceCollectedAtIso:'2026-12-20T00:00:00Z'}, {id:2,campaignId:'c',url:'https://www.youtube.com/watch?v=abcdefghijk&utm_source=test',views:80,likes:null,sourceCollectedAtIso:'2026-12-21T00:00:00Z'}, {id:3,campaignId:'c',url:'https://instagram.com/reel/other/',views:null,likes:0,metric_availability:{views:'restricted'}}]
  const [lane]=sharedPerformanceSummary({campaignId:'c',trackedPosts:posts})
  assert.equal(lane.count,2)
  assert.equal(lane.duplicates,1)
  assert.deepEqual(lane.metrics.views,{value:80,known:1,total:2})
  assert.deepEqual(lane.metrics.likes,{value:0,known:1,total:2})
  assert.equal(lane.dated,1)
  assert.equal(lane.oldest,'2026-12-21T00:00:00.000Z')
  assert.equal(lane.latest,lane.oldest)
  assert.equal(lane.linked,2)
})

test('missing, restricted, pending and malformed metrics stay unknown and same titles never deduplicate', () => {
  const posts=[{id:1,title:'same',views:0,likes:4,metricsPending:true},{id:2,title:'same',views:false,comments:Infinity},{id:3,title:'same',views:'',shares:-1},{id:4,title:'same',views:'12',saves:0,metric_availability:{views:'unverified'}}]
  const [lane,owned]=sharedPerformanceSummary({trackedPosts:posts})
  assert.equal(lane.count,4)
  assert.deepEqual(lane.metrics.views,{value:null,known:0,total:4})
  assert.equal(lane.metrics.saves.value,0)
  assert.equal(lane.dated,0)
  assert.equal(lane.oldest,null)
  assert.equal(owned.count,0)
  assert.equal(owned.metrics.views.value,null)
})

test('published metrics keep independent platform observations and never add across the two execution lanes', () => {
  const remote={posts:[{id:'1:youtube',platform:'youtube',status:'done',metrics:{views:30,shares:2,saves:0},observedAt:'2026-12-21T00:00:00Z'}, {id:'1:instagram',platform:'instagram',status:'done',metrics:{view_count:20,like_count:0,comment_count:2},observedAt:'invalid'}]}
  const [collaboration,owned]=sharedPerformanceSummary({remote,trackedPosts:[{id:1,views:30}]})
  assert.equal(collaboration.metrics.views.value,30)
  assert.deepEqual(owned.metrics.views,{value:50,known:2,total:2})
  assert.equal(owned.metrics.likes.value,0)
  assert.equal(owned.dated,1)
  assert.equal(owned.linked,0)
  for(const link of ['javascript:alert(1)','https://user:secret@example.com/a','http://example.com/a','//example.com/a']) assert.equal(publicContentLink(link),null)
  assert.equal(publicContentLink('https://www.instagram.com/reel/abc/'),'https://www.instagram.com/reel/abc/')
})

test('unknown timezones do not invent collection times or win duplicate observation ordering', () => {
  assert.equal(performanceObservedAt({observedAt:'2026-12-23T09:00:00'}),null)
  assert.equal(performanceObservedAt({observedAt:'2026-12-23T09:00:00+09:00'}),'2026-12-23T00:00:00.000Z')
  const [lane]=sharedPerformanceSummary({trackedPosts:[{id:1,url:'https://youtube.com/shorts/abcdefghijk',views:50,observedAt:'2026-12-23T09:00:00'},{id:2,url:'https://youtu.be/abcdefghijk',views:20,observedAt:'2026-12-22T00:00:00Z'}]})
  assert.equal(lane.metrics.views.value,20)
  assert.equal(lane.dated,1)
})
