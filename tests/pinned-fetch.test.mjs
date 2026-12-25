import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { fetchPinned } from '../server/pinnedFetch.js'
import { createBoundedMap } from '../server/apiGuards.js'

async function withServer(handler, run) {
  const server = createServer(handler)
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  try { return await run(server.address().port) } finally { await new Promise(resolve => server.close(resolve)) }
}

test('MISC-7: 요청은 검증한 주소로만 연결되고 호스트명을 다시 조회하지 않는다', async () => {
  await withServer((request, response) => { response.setHeader('content-type', 'text/plain'); response.end(`host=${request.headers.host}`) }, async (port) => {
    // This hostname does not resolve anywhere; the request only succeeds because the address is pinned.
    const response = await fetchPinned(`http://materials.invalid:${port}/doc.txt`, { address: '127.0.0.1', family: 4 })
    assert.equal(response.status, 200)
    assert.equal(await response.text(), `host=materials.invalid:${port}`)
  })
})

test('MISC-7: 리다이렉트는 따라가지 않고 크기 한도를 넘으면 중단한다', async () => {
  await withServer((request, response) => {
    if (request.url === '/moved') { response.writeHead(302, { location: 'http://169.254.169.254/latest' }); response.end(); return }
    response.end(Buffer.alloc(5000, 1))
  }, async (port) => {
    const moved = await fetchPinned(`http://a.invalid:${port}/moved`, { address: '127.0.0.1', family: 4 })
    assert.equal(moved.status, 302)
    assert.equal(moved.headers.get('location'), 'http://169.254.169.254/latest')
    await assert.rejects(fetchPinned(`http://a.invalid:${port}/big`, { address: '127.0.0.1', family: 4 }, { maxBytes: 1000 }), { status: 413 })
  })
})

test('MISC-7: 지식 URL 다운로드는 일반 fetch 대신 고정 주소 요청을 쓴다', () => {
  const source = readFileSync(new URL('../server/index.js', import.meta.url), 'utf8')
  const body = source.slice(source.indexOf('async function downloadKnowledgeResponse('), source.indexOf('async function fetchKnowledgeUrlAttachment('))
  assert.ok(body.length > 0)
  assert.match(body, /fetchPinned\(target\.url, target\.address/)
  assert.ok(!/await fetch\(/.test(body))
})

test('MISC-9: 발송 중복 메모리는 상한을 넘으면 오래된 항목부터 버린다', () => {
  const map = createBoundedMap(3)
  for (const key of ['a', 'b', 'c']) map.set(key, key)
  map.set('a', 'fresh')
  map.set('d', 'd')
  assert.equal(map.size, 3)
  assert.equal(map.get('b'), undefined)
  assert.equal(map.get('a'), 'fresh')
  assert.equal(map.get('d'), 'd')
  const source = readFileSync(new URL('../server/index.js', import.meta.url), 'utf8')
  assert.match(source, /const outreachDeliveryMemory = createBoundedMap\(/)
})
