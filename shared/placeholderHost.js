// Reserved names that can never belong to a real creator or landing page (RFC 2606 / 6761).
const RESERVED_HOSTS = new Set(['example.com', 'example.org', 'example.net'])
const RESERVED_TLDS = ['example', 'test', 'invalid']

export function isPlaceholderHost(hostname = '') {
  const host = String(hostname).trim().toLowerCase().replace(/\.$/, '')
  if (!host) return false
  if (RESERVED_TLDS.some((tld) => host === tld || host.endsWith(`.${tld}`))) return true
  return [...RESERVED_HOSTS].some((reserved) => host === reserved || host.endsWith(`.${reserved}`))
}

export function isPlaceholderUrl(value = '') {
  try {
    return isPlaceholderHost(new URL(String(value).trim()).hostname)
  } catch {
    return false
  }
}

export function isPlaceholderEmail(value = '') {
  const at = String(value).trim().lastIndexOf('@')
  return at > 0 && isPlaceholderHost(String(value).trim().slice(at + 1))
}
