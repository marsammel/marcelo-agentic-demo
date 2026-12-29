import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, API_URL } from './api'
import type { TrailPoint } from './api'
import {
  knownDeviceIds,
  makeTrailFetcher,
  shouldClearSelection,
  toPolyline,
  trailForSelection,
} from './trail'

const DEVICE = '11111111-1111-1111-1111-111111111111'
const OTHER = '22222222-2222-2222-2222-222222222222'

function point(deviceId: string, lat: number, lng: number): TrailPoint {
  return {
    deviceId,
    lat,
    lng,
    speedKmh: null,
    heading: null,
    recordedAt: '2026-01-01T00:00:00+00:00',
    receivedAt: '2026-01-01T00:00:00+00:00',
  }
}

describe('toPolyline', () => {
  it('toPolyline reverses newest-first into oldest-first lat/lng pairs', () => {
    const newestFirst = [point(DEVICE, 3, 30), point(DEVICE, 2, 20), point(DEVICE, 1, 10)]
    expect(toPolyline(newestFirst)).toEqual([
      [1, 10],
      [2, 20],
      [3, 30],
    ])
  })

  it('toPolyline returns empty for empty input', () => {
    expect(toPolyline([])).toEqual([])
  })
})

describe('trailForSelection', () => {
  it('trailForSelection returns empty when deviceId differs from selectedId', () => {
    const data = { deviceId: OTHER, points: [point(OTHER, 1, 1), point(OTHER, 2, 2)] }
    expect(trailForSelection(data, DEVICE)).toEqual([])
    expect(trailForSelection(data, null)).toEqual([])
    expect(trailForSelection(null, DEVICE)).toEqual([])
  })

  it('returns the polyline when the trail belongs to the selection', () => {
    const data = { deviceId: DEVICE, points: [point(DEVICE, 2, 2), point(DEVICE, 1, 1)] }
    expect(trailForSelection(data, DEVICE)).toEqual([
      [1, 1],
      [2, 2],
    ])
  })

  it('trailForSelection returns empty when the selected device is no longer in the device list', () => {
    const data = { deviceId: DEVICE, points: [point(DEVICE, 2, 2), point(DEVICE, 1, 1)] }
    expect(trailForSelection(data, DEVICE, [OTHER])).toEqual([])
    expect(trailForSelection(data, DEVICE, [])).toEqual([])
  })

  it('trailForSelection returns the polyline when the selected device is still in the device list', () => {
    const data = { deviceId: DEVICE, points: [point(DEVICE, 2, 2), point(DEVICE, 1, 1)] }
    expect(trailForSelection(data, DEVICE, [OTHER, DEVICE])).toEqual([
      [1, 1],
      [2, 2],
    ])
  })
})

describe('api.trail', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('api.trail defaults limit to 50', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(api.trail(DEVICE)).resolves.toEqual([])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/api/devices/${DEVICE}/positions?limit=50`)
  })
})

describe('makeTrailFetcher', () => {
  it('trail fetcher returns null without fetching when nothing is selected', async () => {
    const fetchTrail = vi.fn(async () => [point(DEVICE, 1, 1)])
    const fetcher = makeTrailFetcher(null, fetchTrail)

    await expect(fetcher()).resolves.toBeNull()
    expect(fetchTrail).not.toHaveBeenCalled()
  })

  it('tags the fetched points with the selected device id', async () => {
    const points = [point(DEVICE, 1, 1)]
    const fetcher = makeTrailFetcher(DEVICE, async () => points)

    await expect(fetcher()).resolves.toEqual({ deviceId: DEVICE, points })
  })
})

describe('knownDeviceIds', () => {
  it('knownDeviceIds is undefined until one of the lists has loaded', () => {
    expect(knownDeviceIds(undefined, undefined)).toBeUndefined()
  })

  it('knownDeviceIds returns the union of the device list and the positions', () => {
    expect(knownDeviceIds([DEVICE], [OTHER])).toEqual([DEVICE, OTHER])
    expect(knownDeviceIds([DEVICE], undefined)).toEqual([DEVICE])
    expect(knownDeviceIds(undefined, [OTHER])).toEqual([OTHER])
  })
})

describe('shouldClearSelection', () => {
  it('selection is kept when the device is on the map but not yet in the device list', () => {
    expect(shouldClearSelection(DEVICE, [OTHER], [OTHER, DEVICE])).toBe(false)
  })

  it('selection is kept when the device is in the device list but not on the map', () => {
    expect(shouldClearSelection(DEVICE, [DEVICE], [OTHER])).toBe(false)
  })

  it('selection is cleared when the device is in neither list', () => {
    expect(shouldClearSelection(DEVICE, [OTHER], [OTHER])).toBe(true)
  })

  it('selection is not cleared before both lists have loaded', () => {
    expect(shouldClearSelection(DEVICE, undefined, [OTHER])).toBe(false)
    expect(shouldClearSelection(DEVICE, [OTHER], undefined)).toBe(false)
    expect(shouldClearSelection(DEVICE, undefined, undefined)).toBe(false)
  })

  it('nothing is cleared when nothing is selected', () => {
    expect(shouldClearSelection(null, [OTHER], [OTHER])).toBe(false)
  })
})
