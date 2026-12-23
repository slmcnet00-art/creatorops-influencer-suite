import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'

// Fetches a URL by connecting to an address that was already validated, so the hostname cannot
// resolve to a different (private) address between the check and the request. Redirects are
// never followed; the caller validates each hop itself.
export function fetchPinned(url, address, { headers = {}, timeoutMs = 15_000, maxBytes = Infinity } = {}) {
  const target = new URL(url)
  const send = target.protocol === 'https:' ? httpsRequest : httpRequest
  return new Promise((resolve, reject) => {
    const request = send(target, {
      method: 'GET',
      family: address.family,
      autoSelectFamily: false,
      // Node asks for either one address or, with `all`, a list; answer both forms.
      lookup: (_host, options, callback) => options?.all
        ? callback(null, [{ address: address.address, family: address.family }])
        : callback(null, address.address, address.family),
      headers: { ...headers, 'Accept-Encoding': 'identity' },
    }, (response) => {
      const chunks = []
      let total = 0
      let aborted = false
      response.on('data', (chunk) => {
        total += chunk.byteLength
        if (total > maxBytes) {
          if (!aborted) reject(Object.assign(new Error('The response is larger than the allowed size.'), { status: 413 }))
          aborted = true
          request.destroy()
          return
        }
        chunks.push(chunk)
      })
      response.on('error', (error) => { if (!aborted) reject(error) })
      response.on('end', () => {
        if (aborted) return
        const status = response.statusCode || 502
        const responseHeaders = new Headers()
        for (const [name, value] of Object.entries(response.headers)) {
          if (value !== undefined) responseHeaders.set(name, Array.isArray(value) ? value.join(', ') : String(value))
        }
        const bodyless = status === 204 || status === 205 || status === 304
        resolve(new Response(bodyless ? null : Buffer.concat(chunks, total), { status, headers: responseHeaders }))
      })
    })
    request.setTimeout(timeoutMs, () => request.destroy(Object.assign(new Error('The request timed out.'), { status: 504 })))
    request.on('error', reject)
    request.end()
  })
}
