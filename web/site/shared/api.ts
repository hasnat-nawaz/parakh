// Talks to the Parakh backend (/api, proxied to port 8888 in dev). No mock fallbacks: errors are shown as errors.
import { useCallback, useEffect, useRef, useState } from 'react'
import { deviceTitle, ramText, storageText } from './api-format'
import type { AdminCard, CardSummary, DefectType, PublicCard, Severity } from './api-types'

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, { ...init, signal: init.signal ?? AbortSignal.timeout(30_000) })
  } catch (err) {
    const name = (err as Error)?.name
    if (name === 'AbortError') throw err
    throw new ApiError(0, name === 'TimeoutError' ? 'The server took too long. Try again.' : 'Can’t reach the server. Check your internet.')
  }
  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error
    throw new ApiError(res.status, msg ?? (res.status >= 500 ? 'The server is not answering. Try again.' : `Something went wrong (${res.status}).`))
  }
  if (data === null) throw new ApiError(res.status, 'The server sent an empty reply.')
  return data as T
}

export type Load<T> = { state: 'loading' } | { state: 'error'; error: string; status: number } | { state: 'ready'; data: T }

/** Runs `fetcher` when `key` changes. `retry()` runs it again. */
export function useLoad<T>(key: string, fetcher: (signal: AbortSignal) => Promise<T>): Load<T> & { retry: () => void } {
  const [load, setLoad] = useState<Load<T>>({ state: 'loading' })
  const [n, setN] = useState(0)
  const lastKey = useRef(key)
  useEffect(() => {
    const ctl = new AbortController()
    // A refresh of the same thing keeps showing what is there until the new data arrives.
    const sameKey = lastKey.current === key
    lastKey.current = key
    setLoad(prev => (sameKey && prev.state === 'ready' ? prev : { state: 'loading' }))
    fetcher(ctl.signal).then(
      data => !ctl.signal.aborted && setLoad({ state: 'ready', data }),
      err => !ctl.signal.aborted && setLoad({ state: 'error', error: (err as Error)?.message || 'Something went wrong.', status: err instanceof ApiError ? err.status : 0 }),
    )
    return () => ctl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, n])
  const retry = useCallback(() => setN(x => x + 1), [])
  return { ...load, retry }
}

/* ───────────── Seller login ───────────── */
// Same as the backend's own admin pages: base64("user:password") in localStorage, sent as X-Admin-Auth.
const AUTH_KEY = 'parakh_admin_auth'
let memoryAuth: string | null = null

export function getAuth(): string | null {
  try {
    return localStorage.getItem(AUTH_KEY) ?? memoryAuth
  } catch {
    return memoryAuth
  }
}

function setAuth(username: string, password: string) {
  const token = btoa(unescape(encodeURIComponent(`${username}:${password}`)))
  memoryAuth = token
  try {
    localStorage.setItem(AUTH_KEY, token)
  } catch {
    /* private mode: keep it for this tab only */
  }
}

export function logout() {
  memoryAuth = null
  try {
    localStorage.removeItem(AUTH_KEY)
  } catch {
    /* ignore */
  }
}

/** Checks the name and password with the backend, then keeps the login. */
export async function login(username: string, password: string): Promise<void> {
  await api<{ ok: true }>('/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: username.trim(), password }),
  })
  setAuth(username.trim(), password)
}

/** A call that needs the seller login. A 401 means the login is no longer valid: it is cleared. */
export async function adminApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const auth = getAuth()
  if (!auth) throw new ApiError(401, 'Please log in.')
  try {
    return await api<T>(path, { ...init, headers: { ...(init.headers as Record<string, string>), 'x-admin-auth': auth } })
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) logout()
    throw err
  }
}

/* ───────────── Shop (seller) ───────────── */

const post = (body?: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })

export const getAdminCards = (signal?: AbortSignal) => adminApi<{ cards: CardSummary[] }>('/api/cards', { signal }).then(r => r.cards)
export const getAdminCard = (id: string, signal?: AbortSignal) => adminApi<AdminCard>(`/api/cards/${encodeURIComponent(id)}`, { signal })
/** Human approval: makes the card public. Keeps the shop's private notes as they are. */
export const publishCard = (c: AdminCard, pricePkr: number, warrantyTerms: string) =>
  adminApi<{ cardUrl: string; card: AdminCard }>(`/api/cards/${encodeURIComponent(c.id)}/publish`, post({ pricePkr, warrantyTerms, notes: c.listing.notes }))
export const unpublishCard = (id: string) => adminApi<AdminCard>(`/api/cards/${encodeURIComponent(id)}/unpublish`, post())
/** Asks the AI to write the ad text (can take a while on real AWS). */
export const makeListing = (id: string) =>
  adminApi<{ listingText: string }>(`/api/cards/${encodeURIComponent(id)}/listing`, { ...post(), signal: AbortSignal.timeout(40_000) }).then(r => r.listingText)

/* ───────────── Public catalog ───────────── */

export const getPublicCards = (signal?: AbortSignal) => api<{ cards: CardSummary[] }>('/api/public/cards', { signal }).then(r => r.cards)
export const getPublicCard = (id: string, signal?: AbortSignal) => api<PublicCard>(`/api/cards/${encodeURIComponent(id)}`, { signal })

/** Plain-English name of a defect. */
export function defectName(type: DefectType, severity: Severity): string {
  if (type === 'scratch') return severity === 'light' ? 'light scratch' : severity === 'heavy' ? 'deep scratch' : 'scratch'
  return type.replace('_', ' ')
}

/** "2 light scratches" when every defect is the same kind, "3 found" when mixed, "None" when clean. */
export function summarize(names: string[]): string {
  if (!names.length) return 'None'
  const kinds = [...new Set(names)]
  if (kinds.length > 1) return `${names.length} found`
  const k = kinds[0], plural = names.length > 1 && !k.endsWith('s') ? (k.endsWith('scratch') ? 'es' : 's') : ''
  return `${names.length} ${k}${plural}`
}

/** What the hero card shows, built from one public card. */
export interface HeroCard {
  id: string
  title: string
  storage: string | null
  ram: string | null
  photo: string | null
  score: number | null
  battery: number | null
  defects: string
  price: number | null
}

export function toHeroCard(c: PublicCard): HeroCard {
  const defects = c.frames.flatMap(f => f.defects.filter(d => !d.removed))
  return {
    id: c.id,
    title: deviceTitle(c.device),
    storage: storageText(c.device),
    ram: ramText(c.device),
    photo: c.frames.find(f => f.imageUrl)?.imageUrl ?? null,
    score: c.visual.score,
    battery: c.device.battery?.healthPct ?? null,
    defects: summarize(defects.map(d => defectName(d.type, d.severity))),
    price: c.listing.pricePkr,
  }
}
