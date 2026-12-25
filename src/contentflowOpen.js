import { CONTENTFLOW_ORIGIN } from '../shared/contentflowOrigin.js'
import { getAuthenticatedApiHeaders } from './backendSync.js'

const api = import.meta.env.VITE_CREATOROPS_API_BASE_URL || ''
const ORIGIN = CONTENTFLOW_ORIGIN
// Brands whose connection does not allow entry without login: skip the round trip next time.
const plainOnly = new Set()

export function contentflowPath(href) {
  try {
    const url = new URL(href)
    return url.origin === ORIGIN ? url.pathname + url.search : null
  } catch { return null }
}

// Click handler for a region that contains links to ContentFlow. A link opens already signed in
// for the connected brand when the connection allows it, and as a plain link otherwise.
export function contentflowClickHandler(brandId, { fetchImpl = fetch, open = (...args) => window.open(...args), headers = getAuthenticatedApiHeaders } = {}) {
  return async (event) => {
    const anchor = event.target.closest?.('a[href]')
    const path = anchor && contentflowPath(anchor.href)
    if (!path || brandId == null || plainOnly.has(String(brandId)) || event.defaultPrevented || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    // Opened during the click itself; a window opened after the request would be blocked as a popup.
    const tab = open('about:blank', '_blank')
    let target = anchor.href
    try {
      const response = await fetchImpl(api + '/unified/open', { method: 'POST', headers: await headers(), body: JSON.stringify({ brandId, path }) })
      const payload = await response.json().catch(() => ({}))
      if (response.ok && contentflowPath(payload.data?.url)?.startsWith('/unified/enter?ticket=')) target = payload.data.url
      else if (response.status === 403) plainOnly.add(String(brandId))
    } catch { /* fall back to the plain link and ContentFlow's own login */ }
    if (tab) { tab.opener = null; tab.location.replace(target) } else window.location.assign(target)
  }
}
