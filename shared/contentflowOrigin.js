// Where the production engine (ContentFlow) lives. One default, overridable per deployment so the engine can
// move hosts without a code change: CONTENTFLOW_ORIGIN on the API server, VITE_CONTENTFLOW_ORIGIN in the web build.
export const DEFAULT_CONTENTFLOW_ORIGIN = 'https://contentbot-ep3b.onrender.com'

export function contentflowOrigin(value) {
  try {
    const url = new URL(String(value || '').trim())
    if (url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash) return url.origin
  } catch { /* fall through */ }
  return DEFAULT_CONTENTFLOW_ORIGIN
}

const env = (typeof import.meta !== 'undefined' && import.meta.env) || {}
export const CONTENTFLOW_ORIGIN = contentflowOrigin(env.VITE_CONTENTFLOW_ORIGIN || (typeof process !== 'undefined' && process.env?.CONTENTFLOW_ORIGIN))
