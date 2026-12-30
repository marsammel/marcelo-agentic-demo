// Thin typed client for the GPS Demo backend (see docs/architecture.md → API v1).

/**
 * Picks the backend from the page's query string. Only `app=modern` selects the modern address,
 * and only when that address was built in; every other input answers the legacy address.
 */
export function chooseApi(search: string, legacy: string, modern: string | undefined): string {
  const app = new URLSearchParams(search).get('app')
  return app === 'modern' && modern ? modern : legacy
}

export const LEGACY_URL: string =
  (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:5080'
export const MODERN_URL = import.meta.env.VITE_MODERN_API_URL as string | undefined

const search = (globalThis as { location?: { search: string } }).location?.search ?? ''

export const API_URL: string = chooseApi(search, LEGACY_URL, MODERN_URL)

export interface Device {
  id: string
  name: string
  imei: string | null
  color: string
  createdAt: string
}

export interface LatestPosition {
  deviceId: string
  deviceName: string
  color: string
  lat: number
  lng: number
  speedKmh: number | null
  heading: number | null
  recordedAt: string
}

/** One stored position as returned by `/api/devices/{id}/positions` (newest first). */
export interface TrailPoint {
  deviceId: string
  lat: number
  lng: number
  speedKmh: number | null
  heading: number | null
  recordedAt: string
  receivedAt: string
}

export interface DeviceInput {
  name: string
  color: string
  imei?: string | null
}

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    })
  } catch {
    throw new ApiError(0, 'API offline')
  }
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = (await res.json()) as { title?: string; detail?: string }
      detail = body.detail ?? body.title ?? detail
    } catch {
      /* body was not JSON */
    }
    throw new ApiError(res.status, detail)
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T)
}

export const api = {
  listDevices: () => request<Device[]>('/api/devices'),
  createDevice: (input: DeviceInput) =>
    request<Device>('/api/devices', { method: 'POST', body: JSON.stringify(input) }),
  updateDevice: (id: string, input: DeviceInput) =>
    request<Device>(`/api/devices/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
  deleteDevice: (id: string) => request<void>(`/api/devices/${id}`, { method: 'DELETE' }),
  latestPositions: () => request<LatestPosition[]>('/api/positions/latest'),
  trail: (id: string, limit = 50) =>
    request<TrailPoint[]>(`/api/devices/${id}/positions?limit=${limit}`),
}
