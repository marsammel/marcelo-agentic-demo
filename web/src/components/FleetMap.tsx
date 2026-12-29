import { useEffect } from 'react'
import { CircleMarker, MapContainer, Pane, Polyline, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet'
import type { LatestPosition } from '../lib/api'
import { timeAgo } from '../lib/time'
import { STALE_BADGE_TITLE, isStale } from '../lib/stale'

const SAN_SALVADOR: [number, number] = [13.6929, -89.2182]

function FollowSelected({ position }: { position: LatestPosition | undefined }) {
  const map = useMap()
  const id = position?.deviceId
  useEffect(() => {
    if (position) map.flyTo([position.lat, position.lng], Math.max(map.getZoom(), 14), { duration: 0.8 })
    // Only re-centre when the selection changes, not on every position update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, map])
  return null
}

interface Props {
  positions: LatestPosition[]
  selectedId: string | null
  onSelect: (id: string) => void
  now: number
  /** Oldest → newest `[lat, lng]` pairs for the selected device's trail. */
  trail?: [number, number][]
  trailColor?: string
}

export function FleetMap({ positions, selectedId, onSelect, now, trail, trailColor }: Props) {
  const selected = positions.find((p) => p.deviceId === selectedId)
  return (
    <MapContainer center={SAN_SALVADOR} zoom={12} className="map">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FollowSelected position={selected} />
      {/* Own pane (zIndex 350) sits under the default overlay (400) that holds the markers, so the
          trail never covers them. interactive={false} keeps it from taking clicks. */}
      <Pane name="trail" style={{ zIndex: 350 }}>
        {trail && trail.length >= 2 && (
          <Polyline
            pane="trail"
            interactive={false}
            positions={trail}
            pathOptions={{ color: trailColor ?? '#3388ff', weight: 4, opacity: 0.8 }}
          />
        )}
      </Pane>
      {positions.map((p) => {
        const stale = isStale(p.recordedAt, now)
        return (
        <CircleMarker
          key={p.deviceId}
          center={[p.lat, p.lng]}
          radius={p.deviceId === selectedId ? 11 : 8}
          pathOptions={
            stale
              ? { color: '#ffffff', weight: 2, fillColor: p.color, fillOpacity: 0.35, opacity: 0.5 }
              : { color: '#ffffff', weight: 2, fillColor: p.color, fillOpacity: 0.95, opacity: 1 }
          }
          eventHandlers={{ click: () => onSelect(p.deviceId) }}
        >
          <Tooltip direction="top" offset={[0, -8]} permanent={p.deviceId === selectedId}>
            {p.deviceName}
          </Tooltip>
          <Popup>
            <strong>{p.deviceName}</strong>
            <br />
            {p.speedKmh?.toFixed(0) ?? '–'} km/h · heading {p.heading?.toFixed(0) ?? '–'}°
            <br />
            {p.lat.toFixed(5)}, {p.lng.toFixed(5)}
            <br />
            updated {timeAgo(p.recordedAt, now)}
            {stale && (
              <>
                <br />
                <span className="badge stale" title={STALE_BADGE_TITLE}>stale</span>
              </>
            )}
          </Popup>
        </CircleMarker>
        )
      })}
    </MapContainer>
  )
}
