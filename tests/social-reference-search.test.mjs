import test from 'node:test'
import assert from 'node:assert/strict'
import { collectBravePages, uniqueSocialReferences, enrichPublicSocialReferences } from '../server/socialReferenceSearch.js'
import { parsePublicVideoMetadata, fetchPublicVideoMetadata } from '../server/referenceVideoMedia.js'
import { qualifyReference } from '../shared/referenceCollection.js'

test('Brave uses page offsets and stops at explicit exhaustion even with short pages', async () => {
  const calls=[]
  const rows=await collectBravePages({queries:['recipe'],maxResults:60,rawResultLimit:100,requestPage:async(query,page)=>{
    calls.push([query,page]); return {query:{more_results_available:page===0},web:{results:[{url:String(page)}]}}
  }})
  assert.deepEqual(calls,[['recipe',0],['recipe',1]])
  assert.equal(rows.length,2)
})

test('social identity rejects malformed paths and hosts and preserves case-sensitive shortcodes',()=>{
  const urls=['https://instagram.com/reel/Abc/?utm_source=x','https://www.instagram.com/reels/Abc/','https://instagram.com/reel/abc/','https://instagram.com.evil.test/reel/abc/','https://user:password@instagram.com/reel/test/','https://tiktok.com/@one/video/123','https://www.tiktok.com/@two/video/123/']
  assert.deepEqual(uniqueSocialReferences(urls.map(url=>({url}))).map(r=>r.url),[urls[0],urls[2],urls[5]])
})

test('exact TikTok source metrics qualify a real shortform record without fetching video bytes',async()=>{
  const post={id:'123456789',region:'KR',video:{duration:33,playAddr:'https://v16.tiktokcdn.com/clip.mp4'},stats:{playCount:600000,diggCount:0,commentCount:5},desc:'recipe'}
  const html='<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">'+JSON.stringify({__DEFAULT_SCOPE__:{'webapp.video-detail':{itemInfo:{itemStruct:post}}}})+'</script>'
  let requests=0
  const url='https://www.tiktok.com/@cook/video/123456789'
  const [item]=await enrichPublicSocialReferences([{url,title:'recipe',country:'JP',views:999999}],(url,signal)=>fetchPublicVideoMetadata(url,{signal,resolveDns:async()=>[{address:'8.8.8.8'}],fetchImpl:async()=>{requests++;return new Response(html)}}))
  assert.equal(requests,1);assert.equal(item.views,600000);assert.equal(item.likes,0);assert.equal(item.shares,null);assert.equal(item.country,'KR');assert.equal(item.duration,33)
  assert.ok(qualifyReference(item,{platforms:['TikTok'],countries:['KR'],minViews:500000,maxDuration:180}))
  assert.throws(()=>parsePublicVideoMetadata(html,'tiktok:other'))
  assert.equal(item.mediaUrl,undefined)
})

test('Instagram exact source preserves unknown country and missing counts; blocked pages stay unqualified',async()=>{
  const post={shortcode:'Abc',is_video:true,video_duration:20,video_view_count:700000}
  const html='{"contextJSON":'+JSON.stringify(JSON.stringify({gql_data:{shortcode_media:post}}))+'}'
  const data=parsePublicVideoMetadata(html,'instagram:Abc')
  assert.equal(data.views,700000);assert.equal(data.likes,null);assert.equal(data.country,'')
  const original={url:'https://instagram.com/reel/Abc/',title:'recipe',country:'KR',views:999999}
  const criteria={platforms:['Instagram'],countries:['KR'],minViews:500000,maxDuration:180}
  const [item]=await enrichPublicSocialReferences([original],async()=>data)
  assert.equal(qualifyReference(item,criteria),null)
  const [blocked]=await enrichPublicSocialReferences([original],async()=>{throw Error('blocked')})
  assert.deepEqual(blocked,original);assert.equal(qualifyReference(blocked,criteria),null)
})
