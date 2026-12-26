import { useEffect, useState } from 'react'
import { getAuthenticatedApiHeaders } from './backendSync.js'

const api = import.meta.env.VITE_CREATOROPS_API_BASE_URL || ''

// The report's owned-content totals for a campaign (counts and public metrics only; advertiser accounts may read it).
export function useOwnedSnapshot(brandId, campaignId, enabled) {
  const [state, setState] = useState({ key: '', status: 'loading', remote: null })
  const key = enabled && brandId != null && campaignId != null ? `${brandId}:${campaignId}` : ''
  useEffect(() => {
    if (!key) return undefined
    const controller = new AbortController()
    ;(async () => {
      try {
        const response = await fetch(`${api}/unified/report-summary?${new URLSearchParams({ brandId: String(brandId), campaignId: String(campaignId) })}`, { headers: await getAuthenticatedApiHeaders(), signal: controller.signal })
        const payload = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(payload.message || '자체 제작 기록을 불러오지 못했습니다.')
        setState({ key, status: 'ready', remote: payload.data || {} })
      } catch (error) { if (error.name !== 'AbortError') setState({ key, status: 'error', remote: null }) }
    })()
    return () => controller.abort()
  }, [key, brandId, campaignId])
  if (!key) return { status: 'off', remote: null }
  return state.key === key ? state : { status: 'loading', remote: null }
}

// How many owned-production items wait for a person (review, comments, DMs); null when not connected or unknown.
export function useOwnedWaiting(brandId, enabled, refresh = '') {
  const [state, setState] = useState({ key: '', count: null })
  const key = enabled && brandId != null ? String(brandId) : ''
  useEffect(() => {
    if (!key) return undefined
    const controller = new AbortController()
    ;(async () => {
      try {
        const response = await fetch(`${api}/unified/counts?${new URLSearchParams({ brandId: key })}`, { headers: await getAuthenticatedApiHeaders(), signal: controller.signal })
        const payload = await response.json().catch(() => ({})), data = response.ok ? payload.data : null
        const parts = data ? ['review', 'comment', 'dm'].map(name => data[name]).filter(value => Number.isSafeInteger(value)) : []
        setState({ key, count: parts.length ? parts.reduce((sum, value) => sum + value, 0) : null })
      } catch (error) { if (error.name !== 'AbortError') setState({ key, count: null }) }
    })()
    return () => controller.abort()
  }, [key, refresh])
  return state.key === key ? state.count : null
}
