import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { clearGmailAuth, gmailAuthForUser, readGmailAuth, writeGmailAuth, GMAIL_AUTH_STORE_KEY } from '../src/gmailAuthStore.js'

const memoryStorage = () => { const map = new Map(); return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k) } }

test('Gmail 토큰은 연결한 사용자에게만 반환되고 다른 사용자·로그아웃 상태에는 반환되지 않는다', () => {
  const storage = memoryStorage()
  const saved = writeGmailAuth(storage, { accessToken: 'a', refreshToken: 'r' }, 'user-a')
  assert.equal(saved.userId, 'user-a')
  const stored = readGmailAuth(storage)
  assert.equal(gmailAuthForUser(stored, 'user-a').refreshToken, 'r')
  assert.equal(gmailAuthForUser(stored, 'user-b'), null)
  assert.equal(gmailAuthForUser(stored, 'signed-out'), null)
  // A token saved before user binding existed is not handed to whoever signs in next.
  assert.equal(gmailAuthForUser({ accessToken: 'legacy' }, 'user-a'), null)
  // Refreshing keeps the original owner.
  assert.equal(writeGmailAuth(storage, { ...stored, accessToken: 'b' }, 'user-a').userId, 'user-a')
  clearGmailAuth(storage)
  assert.equal(storage.getItem(GMAIL_AUTH_STORE_KEY), null)
})

test('손상된 저장값은 연결 없음으로 처리한다', () => {
  const storage = memoryStorage()
  storage.setItem(GMAIL_AUTH_STORE_KEY, '{broken')
  assert.equal(readGmailAuth(storage), null)
})

test('로그아웃은 Gmail 토큰을 지운다', () => {
  const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const body = source.slice(source.indexOf('const disconnectAuth = async'), source.indexOf('const testProductionApis'))
  assert.match(body, /clearGmailAuth\(window\.localStorage\)/)
  assert.ok(!source.includes("localStorage.getItem(GMAIL_AUTH_STORE_KEY)"))
})

test('OUT-5: Gmail 코드 교환 결과는 세션 갱신이나 시계 틱으로 버려지지 않는다', () => {
  const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const start = source.indexOf("if (params.get('google_oauth') !== '1') return undefined")
  const effect = source.slice(start, source.indexOf('}, [', source.indexOf('exchangeGoogleCode()', start)) + 140)
  assert.ok(!/cancelled/.test(effect))
  assert.ok(!/gmailClock/.test(effect))
})
