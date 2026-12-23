import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { createHash } from 'node:crypto'
import { referenceKey } from '../shared/referenceCollection.js'

export const VIDEO_MAX_BYTES = 20 * 1024 * 1024
const issue = (status, message) => Object.assign(new Error(message), { status })
const badSource = () => issue(422, '공개 원본 영상에 접근할 수 없습니다. 접근 제한을 우회하지 않으며, 사용 권한이 있는 MP4 파일을 올려 분석할 수 있습니다.')
export function canonicalVideoUrl(value) {
  const key = referenceKey(value)
  if (!key) throw issue(400, 'YouTube·Instagram·TikTok의 원본 영상 링크를 선택해주세요.')
  const url = new URL(value)
  if (url.username || url.password || (url.port && url.port !== '443')) throw issue(400, '원본 영상 링크를 확인해주세요.')
  if (key.startsWith('youtube:')) return `https://www.youtube.com/watch?v=${key.slice(8)}`
  if (key.startsWith('instagram:')) return `https://www.instagram.com/reel/${key.slice(10)}/`
  return `https://www.tiktok.com/${url.pathname.split('/').filter(Boolean).join('/')}`
}
function publicAddress(address) {
  if (isIP(address) === 4) {
    const [a, b] = address.split('.').map(Number)
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127))
  }
  return isIP(address) === 6 && !/^(::|fc|fd|fe[89ab])/i.test(address)
}
export async function validateVideoFetchUrl(value, { media = false, resolveDns = lookup } = {}) {
  let u
  try { u = new URL(value) } catch { throw badSource() }
  const host = u.hostname.toLowerCase()
  const allowed = media ? ['cdninstagram.com', 'fbcdn.net', 'tiktokcdn.com', 'tiktok.com', 'tiktokv.com', 'byteoversea.com', 'ibytedtos.com', 'muscdn.com'].some(h => host === h || host.endsWith('.' + h)) : ['www.instagram.com', 'www.tiktok.com'].includes(host)
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || isIP(host) || !allowed) throw badSource()
  const addresses = await resolveDns(host, { all: true })
  if (!addresses.length || addresses.some(x => !publicAddress(x.address))) throw badSource()
  return u.href
}
async function boundedFetch(url, { media = false, fetchImpl = fetch, resolveDns = lookup, signal } = {}) {
  for (let i = 0; i < 4; i++) {
    url = await validateVideoFetchUrl(url, { media, resolveDns })
    const r = await fetchImpl(url, { redirect: 'manual', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000), headers: { Accept: media ? 'video/mp4' : 'text/html', 'User-Agent': 'CreatorOpsReferenceAnalysis/1.0' } })
    if ([301, 302, 303, 307, 308].includes(r.status)) { await r.body?.cancel(); const next = r.headers.get('location'); if (!next) throw badSource(); url = new URL(next, url).href; continue }
    if (!r.ok) { await r.body?.cancel(); throw badSource() }
    const max = media ? VIDEO_MAX_BYTES : 4 * 1024 * 1024
    if (Number(r.headers.get('content-length')) > max) { await r.body?.cancel(); throw issue(413, '영상은 20MB 이하의 MP4로 분석해주세요.') }
    const chunks = []; let size = 0
    if (!r.body) throw badSource()
    const reader = r.body.getReader()
    try { while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > max) throw issue(413, '분석할 영상 또는 원본 페이지가 너무 큽니다.'); chunks.push(Buffer.from(value)) } } finally { await reader.cancel().catch(() => {}); reader.releaseLock() }
    return { bytes: Buffer.concat(chunks), contentType: r.headers.get('content-type') || '' }
  }
  throw badSource()
}
function mp4Boxes(bytes, start = 0, end = bytes.length) {
  const rows = []
  for (let offset = start, count = 0; offset + 8 <= end && count < 10000; count++) {
    let size = bytes.readUInt32BE(offset), header = 8
    if (size === 1) { if (offset + 16 > end) throw badSource(); const wide = bytes.readBigUInt64BE(offset + 8); if (wide > BigInt(Number.MAX_SAFE_INTEGER)) throw badSource(); size = Number(wide); header = 16 }
    if (size === 0) size = end - offset
    if (size < header || offset + size > end) throw badSource()
    rows.push({ type: bytes.toString('ascii', offset + 4, offset + 8), start: offset + header, end: offset + size })
    offset += size
  }
  return rows
}
export function inspectMp4(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 24 || bytes.length > VIDEO_MAX_BYTES) throw issue(413, '영상은 20MB 이하의 MP4로 올려주세요.')
  const top = mp4Boxes(bytes), moov = top.find(b => b.type === 'moov')
  if (!top.some(b => b.type === 'ftyp') || !moov) throw issue(422, '영상 메타데이터가 있는 정상 MP4 파일이 필요합니다.')
  const children = mp4Boxes(bytes, moov.start, moov.end), mvhd = children.find(b => b.type === 'mvhd')
  if (!mvhd) throw badSource()
  const version = bytes[mvhd.start], scaleAt = mvhd.start + (version === 1 ? 20 : 12), lengthAt = scaleAt + 4
  if (![0, 1].includes(version) || lengthAt + (version === 1 ? 8 : 4) > mvhd.end) throw badSource()
  const scale = bytes.readUInt32BE(scaleAt), length = version === 1 ? Number(bytes.readBigUInt64BE(lengthAt)) : bytes.readUInt32BE(lengthAt), duration = length / scale
  if (!Number.isFinite(duration) || duration <= 0 || duration > 180.05) throw issue(422, '실영상 분석은 180초 이하 숏폼을 대상으로 합니다.')
  const hasAudio = children.filter(b => b.type === 'trak').some(trak => mp4Boxes(bytes, trak.start, trak.end).filter(b => b.type === 'mdia').some(mdia => mp4Boxes(bytes, mdia.start, mdia.end).some(b => b.type === 'hdlr' && b.start + 12 <= b.end && bytes.toString('ascii', b.start + 8, b.start + 12) === 'soun')))
  return { duration, hasAudio, sha256: createHash('sha256').update(bytes).digest('hex') }
}
export function decodeVideoUpload(upload) {
  if (!upload || upload.mimeType !== 'video/mp4' || typeof upload.base64 !== 'string' || upload.base64.length > Math.ceil(VIDEO_MAX_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(upload.base64)) throw issue(400, '20MB 이하 MP4 파일을 선택해주세요.')
  const bytes = Buffer.from(upload.base64, 'base64')
  return { bytes, ...inspectMp4(bytes), kind: 'uploaded-mp4' }
}
export async function resolveReferenceVideo(reference, upload, { fetchImpl = fetch, resolveDns = lookup, youtubeDuration } = {}) {
  const url = canonicalVideoUrl(reference.url), key = referenceKey(url)
  if (upload) return { ...decodeVideoUpload(upload), url, referenceKey: key }
  if (key.startsWith('youtube:')) {
    const duration = await youtubeDuration(key.slice(8))
    if (!Number.isFinite(duration) || duration <= 0 || duration > 180) throw issue(422, '공개된 180초 이하 YouTube 영상을 선택해주세요.')
    return { kind: 'youtube-url', url, referenceKey: key, duration, hasAudio: null, sha256: createHash('sha256').update(url).digest('hex') }
  }
  const { mediaUrl } = await fetchPublicVideoMetadata(url, { fetchImpl, resolveDns })
  const media = await boundedFetch(mediaUrl, { media: true, fetchImpl, resolveDns })
  if (!/video\/mp4|application\/octet-stream/i.test(media.contentType)) throw badSource()
  return { ...inspectMp4(media.bytes), bytes: media.bytes, kind: 'public-mp4', url, referenceKey: key }
}

// Metadata is read from the exact public post, never from a profile or a nearby video.
export function parsePublicVideoMetadata(html, key) {
  const count = value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
  const duration = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
  try {
    if (key.startsWith('instagram:')) {
      const marker = '"contextJSON":', i = html.indexOf(marker)
      if (i < 0) throw badSource()
      const encoded = html.slice(i + marker.length).match(/^\s*("(?:\\.|[^"\\])*")/s)?.[1]
      const v = JSON.parse(JSON.parse(encoded)).gql_data?.shortcode_media
      if (v?.shortcode !== key.slice(10) || v?.is_video !== true) throw badSource()
      const country = typeof v.location?.country_code === 'string' && /^[A-Z]{2}$/.test(v.location.country_code) ? v.location.country_code : ''
      return { mediaUrl:v.video_url, duration:duration(v.video_duration), views:count(v.video_view_count ?? v.video_play_count), likes:count(v.edge_media_preview_like?.count), comments:count(v.edge_media_to_comment?.count ?? v.edge_media_to_parent_comment?.count), shares:null, country, countryBasis:country ? 'Instagram 원본 게시물에 표시된 장소 국가' : '', description:v.edge_media_to_caption?.edges?.[0]?.node?.text || '', thumbnail:v.display_url, followers:count(v.owner?.edge_followed_by?.count) }
    } else {
      const match = html.match(/<script[^>]*id=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>([\s\S]*?)<\/script>/i)
      const v = JSON.parse(match?.[1]).__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct
      if (v?.id !== key.slice(7)) throw badSource()
      const region = typeof v.region === 'string' && /^[A-Z]{2}$/.test(v.region) ? v.region : ''
      return { mediaUrl:v.video?.playAddr, duration:duration(v.video?.duration), views:count(v.stats?.playCount), likes:count(v.stats?.diggCount), comments:count(v.stats?.commentCount), shares:count(v.stats?.shareCount), country:region, countryBasis:region ? 'TikTok 원본 게시물의 region 필드' : '', description:typeof v.desc === 'string' ? v.desc : '', thumbnail:v.video?.cover, followers:count(v.authorStats?.followerCount) }
    }
  } catch { throw badSource() }
}

export async function fetchPublicVideoMetadata(value, { fetchImpl = fetch, resolveDns = lookup, signal } = {}) {
  const url = canonicalVideoUrl(value), key = referenceKey(url)
  if (!key.startsWith('instagram:') && !key.startsWith('tiktok:')) throw badSource()
  const pageUrl = key.startsWith('instagram:') ? url + 'embed/captioned/' : url
  const { bytes } = await boundedFetch(pageUrl, { fetchImpl, resolveDns, signal })
  return parsePublicVideoMetadata(bytes.toString('utf8'), key)
}
