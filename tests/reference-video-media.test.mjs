import test from 'node:test'
import assert from 'node:assert/strict'
import { canonicalVideoUrl, validateVideoFetchUrl, inspectMp4, decodeVideoUpload, resolveReferenceVideo } from '../server/referenceVideoMedia.js'
import { mp4 } from './fixtures/reference-video.mjs'
const dns = async () => [{ address: '8.8.8.8' }]

test('video sources canonicalize selected post URLs and reject profiles, login pages and credentials', () => {
  assert.equal(canonicalVideoUrl('https://youtu.be/abcdefghijk?feature=shared'), 'https://www.youtube.com/watch?v=abcdefghijk')
  assert.equal(canonicalVideoUrl('https://instagram.com/p/clip/?tracking=private'), 'https://www.instagram.com/reel/clip/')
  for (const url of ['http://youtube.com/shorts/abcdefghijk', 'https://www.instagram.com/accounts/login/', 'https://www.tiktok.com/@name', 'https://user:pass@www.youtube.com/shorts/abcdefghijk', 'https://www.youtube.com:444/shorts/abcdefghijk']) assert.throws(() => canonicalVideoUrl(url))
})
test('media fetching rejects lookalike domains, private DNS, metadata endpoints and downgrade URLs', async () => {
  assert.equal(await validateVideoFetchUrl('https://v16.tiktokcdn.com/file.mp4', { media: true, resolveDns: dns }), 'https://v16.tiktokcdn.com/file.mp4')
  for (const url of ['https://tiktokcdn.com.evil.test/x', 'http://v16.tiktokcdn.com/x', 'https://127.0.0.1/x', 'https://v16.tiktokcdn.com:444/x', 'https://user:pass@v16.tiktokcdn.com/x', 'https://169.254.169.254/x']) await assert.rejects(validateVideoFetchUrl(url, { media: true, resolveDns: dns }))
  for (const address of ['127.0.0.1', '10.0.0.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1']) await assert.rejects(validateVideoFetchUrl('https://v16.tiktokcdn.com/x', { media: true, resolveDns: async () => [{ address }] }))
})
test('MP4 duration and audio presence are read from binary metadata, not client claims', () => {
  assert.equal(inspectMp4(mp4(12.5)).duration, 12.5)
  assert.equal(inspectMp4(mp4(12.5)).hasAudio, true)
  assert.equal(inspectMp4(mp4(4, false)).hasAudio, false)
  assert.throws(() => inspectMp4(mp4(181)), /180초/)
  assert.throws(() => inspectMp4(Buffer.from('<html>not video</html>')))
  assert.throws(() => decodeVideoUpload({ mimeType: 'video/mp4', base64: 'not base64 %' }))
  assert.throws(() => decodeVideoUpload({ mimeType: 'text/html', base64: mp4().toString('base64') }))
})
test('YouTube uses independently retrieved duration and actual provider video URI without downloading', async () => {
  let checked = ''
  const source = await resolveReferenceVideo({ url: 'https://youtu.be/abcdefghijk', duration: 1 }, null, { youtubeDuration: async id => { checked = id; return 30 }, fetchImpl: () => { throw Error('must not download YouTube') } })
  assert.equal(checked, 'abcdefghijk'); assert.equal(source.duration, 30); assert.equal(source.kind, 'youtube-url')
  await assert.rejects(resolveReferenceVideo({ url: source.url }, null, { youtubeDuration: async () => 181 }), /180초/)
})
test('public TikTok resolution verifies the selected video ID and decodes real MP4 metadata', async () => {
  const url = 'https://www.tiktok.com/@creator/video/123456789'
  const page = '<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">' + JSON.stringify({ __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct: { id: '123456789', video: { playAddr: 'https://v16.tiktokcdn.com/video.mp4' } } } } } }) + '</script>'
  let calls = 0
  const source = await resolveReferenceVideo({ url }, null, { resolveDns: dns, fetchImpl: async () => { calls++; return calls === 1 ? new Response(page) : new Response(mp4(20), { headers: { 'content-type': 'video/mp4' } }) } })
  assert.equal(source.kind, 'public-mp4'); assert.equal(source.duration, 20); assert.equal(source.referenceKey, 'tiktok:123456789'); assert.equal(calls, 2)
  await assert.rejects(resolveReferenceVideo({ url }, null, { resolveDns: dns, fetchImpl: async () => new Response(page.replace('123456789', '999999999')) }))
})
test('login/blocked pages never become metadata-only video analysis and redirects stay on approved origins', async () => {
  let calls = 0
  await assert.rejects(resolveReferenceVideo({ url: 'https://instagram.com/reel/test/' }, null, { resolveDns: dns, fetchImpl: async () => { calls++; return new Response('login', { status: 403 }) } }), /접근/)
  assert.equal(calls, 1)
  await assert.rejects(resolveReferenceVideo({ url: 'https://instagram.com/reel/test/' }, null, { resolveDns: dns, fetchImpl: async () => new Response('', { status: 302, headers: { location: 'https://attacker.test/x' } }) }))
})
test('an uploaded source records the actual file hash and does not fetch a claimed original link', async () => {
  const source = await resolveReferenceVideo({ url: 'https://instagram.com/reel/test/' }, { mimeType: 'video/mp4', base64: mp4(15).toString('base64') }, { fetchImpl: () => { throw Error('unexpected fetch') } })
  assert.equal(source.kind, 'uploaded-mp4'); assert.equal(source.duration, 15); assert.match(source.sha256, /^[a-f\d]{64}$/)
})
