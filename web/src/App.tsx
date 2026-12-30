import { useCallback, useEffect, useMemo, useState } from 'react'
import { DevicePanel } from './components/DevicePanel'
import { FleetMap } from './components/FleetMap'
import { api, API_URL } from './lib/api'
import type { LatestPosition } from './lib/api'
import { knownDeviceIds, makeTrailFetcher, shouldClearSelection, trailForSelection } from './lib/trail'
import { usePolling } from './lib/usePolling'

const TRAIL_LIMIT = 50

export default function App() {
  const positions = usePolling(api.latestPositions, 2000)
  const devices = usePolling(api.listDevices, 5000)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const fetchTrail = useCallback(
    () => makeTrailFetcher(selectedId, (id) => api.trail(id, TRAIL_LIMIT))(),
    [selectedId],
  )
  const trail = usePolling(fetchTrail, 2000)
  const { refresh: refreshTrail } = trail

  useEffect(() => {
    refreshTrail()
  }, [selectedId, refreshTrail])

  const deviceIds = useMemo(() => devices.data?.map((d) => d.id), [devices.data])
  const positionIds = useMemo(() => positions.data?.map((p) => p.deviceId), [positions.data])
  // Known = in the device list or on the map. The list polls more slowly than positions, so a
  // marker can be clickable before the list has it.
  const knownIds = useMemo(() => knownDeviceIds(deviceIds, positionIds), [deviceIds, positionIds])

  // A selected device deleted elsewhere (another client, curl, backend restart) is dropped
  // from the selection once it is in neither list, which also stops the trail polling.
  // Only checked once both lists have loaded (see shouldClearSelection).
  // Adjusted during render (React's "storing information from previous renders" pattern) so the
  // cleared selection applies before the next paint, without a setState-in-effect cascade.
  if (shouldClearSelection(selectedId, deviceIds, positionIds)) {
    setSelectedId(null)
  }

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const latest = useMemo(() => {
    const m = new Map<string, LatestPosition>()
    for (const p of positions.data ?? []) m.set(p.deviceId, p)
    return m
  }, [positions.data])

  // Trail errors are deliberately excluded: only positions and devices drive the banner.
  const offline = positions.error !== null && devices.error !== null

  const trailPoints = useMemo(
    () => trailForSelection(trail.data, selectedId, knownIds),
    [trail.data, selectedId, knownIds],
  )
  const trailColor =
    devices.data?.find((d) => d.id === selectedId)?.color ?? latest.get(selectedId ?? '')?.color

  return (
    <div className="layout">
      <DevicePanel
        devices={devices.data ?? []}
        latest={latest}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onChanged={() => { devices.refresh(); positions.refresh() }}
        now={now}
      />
      <main className="map-wrap">
        {offline && <div className="banner" role="status">API offline at {API_URL} · retrying…</div>}
        <FleetMap
          positions={positions.data ?? []}
          selectedId={selectedId}
          onSelect={setSelectedId}
          now={now}
          trail={trailPoints}
          trailColor={trailColor}
        />
        <div className="legend">{latest.size} live · polling every 2 s · {API_URL}</div>
      </main>
    </div>
  )
}
