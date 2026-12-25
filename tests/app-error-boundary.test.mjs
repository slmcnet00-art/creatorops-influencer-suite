import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import AppErrorBoundary from '../src/AppErrorBoundary.js'

test('렌더 오류가 나면 빈 화면 대신 복구 안내를 보여준다', () => {
  assert.deepEqual(AppErrorBoundary.getDerivedStateFromError(new Error('x')), { failed: true })
  const healthy = new AppErrorBoundary({ children: 'app' })
  assert.equal(healthy.render(), 'app')
  const failed = new AppErrorBoundary({ children: 'app' })
  failed.state = { failed: true }
  const view = failed.render()
  assert.equal(view.props.role, 'alert')
  assert.match(JSON.stringify(view.props.children), /새로고침/)
})

test('앱 최상위가 오류 경계로 감싸져 있다', () => {
  const main = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8')
  assert.match(main, /<AppErrorBoundary>\s*<App \/>\s*<\/AppErrorBoundary>/)
})
