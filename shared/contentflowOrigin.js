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

// A set-but-unusable value must not fall back silently: the default is the old host.
export function originSetting(name, value, fallback, parse) {
  const text = String(value || '').trim(), origin = parse(text)
  if (text && origin === fallback && text.replace(/\/$/, '') !== fallback) console.warn(`[config] ${name} is not a bare https origin; using ${fallback}`)
  return origin
}

const env = (typeof import.meta !== 'undefined' && import.meta.env) || {}
export const CONTENTFLOW_ORIGIN = originSetting('CONTENTFLOW_ORIGIN', env.VITE_CONTENTFLOW_ORIGIN || (typeof process !== 'undefined' && process.env?.CONTENTFLOW_ORIGIN), DEFAULT_CONTENTFLOW_ORIGIN, contentflowOrigin)
