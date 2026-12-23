import { Component, createElement } from 'react'

// Last line of defence: a render error in any screen shows a recovery message instead of a blank
// page. The workspace itself stays in the browser cache and the team database.
export default class AppErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error, info) {
    console.error('CreatorOps screen error:', error, info?.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return createElement('div', { role: 'alert', style: { maxWidth: 520, margin: '96px auto', padding: 24, fontFamily: 'inherit', lineHeight: 1.6 } },
      createElement('h1', { style: { fontSize: 20, marginBottom: 8 } }, '화면을 표시하는 중 문제가 발생했습니다'),
      createElement('p', null, '저장된 데이터는 그대로 있습니다. 새로고침해도 같은 화면이 나오면 관리자에게 알려주세요.'),
      createElement('button', { type: 'button', onClick: () => window.location.reload(), style: { marginTop: 16, padding: '8px 16px' } }, '새로고침'),
    )
  }
}
