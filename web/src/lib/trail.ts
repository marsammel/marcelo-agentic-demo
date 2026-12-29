import type { TrailPoint } from './api'

/** A trail poll result, tagged with the device it belongs to. */
export interface TrailData {
  deviceId: string
  points: TrailPoint[]
}

/** The API returns newest first; the map needs oldest → newest `[lat, lng]` pairs. */
export function toPolyline(points: TrailPoint[]): [number, number][] {
  return [...points].reverse().map((p): [number, number] => [p.lat, p.lng])
}

/**
 * Returns the polyline only when the trail belongs to the current selection, so a stale
 * trail from the previously selected device never flashes on the map.
 * When `knownIds` is given (the current device list), a selection that is no longer in it
 * (deleted elsewhere) also yields an empty polyline.
 */
export function trailForSelection(
  data: TrailData | null,
  selectedId: string | null,
  knownIds?: readonly string[],
): [number, number][] {
  if (data === null || selectedId === null || data.deviceId !== selectedId) return []
  if (knownIds !== undefined && !knownIds.includes(selectedId)) return []
  return toPolyline(data.points)
}

/**
 * Builds the polling fetcher for the selected device. With nothing selected it resolves
 * `null` without touching the network.
 */
export function makeTrailFetcher(
  selectedId: string | null,
  fetchTrail: (id: string) => Promise<TrailPoint[]>,
): () => Promise<TrailData | null> {
  return () => {
    if (selectedId === null) return Promise.resolve(null)
    return fetchTrail(selectedId).then((points) => ({ deviceId: selectedId, points }))
  }
}

/**
 * Ids known to exist: the union of the device list and the live positions. Both read models
 * come from the same store, and the device list polls more slowly (5 s) than positions (2 s),
 * so a marker on the map can belong to a device the list does not have yet.
 * Returns `undefined` only while neither list has loaded.
 */
export function knownDeviceIds(
  deviceIds: readonly string[] | undefined,
  positionIds: readonly string[] | undefined,
): readonly string[] | undefined {
  if (deviceIds === undefined && positionIds === undefined) return undefined
  return [...(deviceIds ?? []), ...(positionIds ?? [])]
}

/**
 * True when a selected device has gone from both the device list and the map (deleted
 * elsewhere). Never true before both lists have loaded, so a slow first fetch cannot clear
 * a valid selection.
 */
export function shouldClearSelection(
  selectedId: string | null,
  deviceIds: readonly string[] | undefined,
  positionIds: readonly string[] | undefined,
): boolean {
  if (selectedId === null || deviceIds === undefined || positionIds === undefined) return false
  return !deviceIds.includes(selectedId) && !positionIds.includes(selectedId)
}
