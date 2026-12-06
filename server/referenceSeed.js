import { readFileSync } from 'node:fs'
import { qualifyReference } from '../shared/referenceCollection.js'
export const referenceSeed = JSON.parse(readFileSync(new URL('./data/food-references.json', import.meta.url), 'utf8'))
const ids = JSON.parse(readFileSync(new URL('./data/food-youtube-ids.json', import.meta.url), 'utf8'))
export const seedStatus = { youtube: 'pending', message: 'YouTube 원본 링크는 공식 API로 현재 정보를 조회한 후 표시합니다.' }
export function isoDuration(value = '') { const m = value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/); return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0 }
export async function refreshYouTubeReferenceSeed({ fetchJson, key, now = () => new Date() }) {
  if (!key) { seedStatus.youtube = 'not_connected'; return }
  const rows = []
  try {
    for (let i = 0; i < ids.length; i += 50) {
      const params = new URLSearchParams({ part: 'snippet,statistics,contentDetails', id: ids.slice(i, i + 50).join(','), key })
      const payload = await fetchJson(`https://www.googleapis.com/youtube/v3/videos?${params}`)
      rows.push(...(payload.items || []))
    }
    const channels = {}, channelIds = [...new Set(rows.map(v => v.snippet.channelId))]
    for (let i = 0; i < channelIds.length; i += 50) {
      const params = new URLSearchParams({ part: 'snippet', id: channelIds.slice(i, i + 50).join(','), key })
      const payload = await fetchJson(`https://www.googleapis.com/youtube/v3/channels?${params}`)
      for (const c of payload.items || []) channels[c.id] = c.snippet?.country
    }
    const checked = now().toISOString(), criteria = { countries: ['KR', 'JP', 'US'], platforms: ['YouTube'], minViews: 500000, maxDuration: 180 }
    const refreshed = rows.map(v => qualifyReference({ url: `https://www.youtube.com/shorts/${v.id}`, title: v.snippet.title, description: v.snippet.description.slice(0, 800),
      country: channels[v.snippet.channelId], countryBasis: 'YouTube 채널 등록국', countrySource: `https://www.youtube.com/channel/${v.snippet.channelId}/about`,
      views: Number(v.statistics?.viewCount), duration: isoDuration(v.contentDetails?.duration), channel: v.snippet.channelTitle, likes: Number(v.statistics?.likeCount || 0), comments: Number(v.statistics?.commentCount || 0),
      thumbnailUrl: v.snippet.thumbnails?.medium?.url, collectedAt: checked, viewsAsOf: checked, source: 'YouTube Data API videos.list + channels.list', sourceProvider: 'youtube-data-api', tags: ['푸드', 'food'], titleKind: '원문 제목' }, criteria, now().getTime())).filter(Boolean)
    referenceSeed.splice(0, referenceSeed.length, ...referenceSeed.filter(r => r.platform !== 'YouTube'), ...refreshed)
    seedStatus.youtube = 'ready'; seedStatus.message = `이번 조사 원본 링크 ${ids.length}개 중 현재 조건을 확인한 YouTube 영상 ${refreshed.length}개를 표시합니다.`
  } catch { seedStatus.youtube = 'retry_needed'; seedStatus.message = 'YouTube 자료 갱신이 중단됐습니다. 이전 자료는 30일 이내 확인한 것만 표시합니다.' }
}
