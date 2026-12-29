import { useState } from 'react'
import type { FormEvent } from 'react'
import { api, ApiError } from '../lib/api'
import type { Device, LatestPosition } from '../lib/api'
import { timeAgo } from '../lib/time'
import { STALE_BADGE_TITLE, isStale } from '../lib/stale'

const PALETTE = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#008080', '#9a6324']

interface Props {
  devices: Device[]
  latest: Map<string, LatestPosition>
  selectedId: string | null
  onSelect: (id: string | null) => void
  onChanged: () => void
  now: number
}

export function DevicePanel({ devices, latest, selectedId, onSelect, onChanged, now }: Props) {
  const [name, setName] = useState('')
  const [color, setColor] = useState(PALETTE[devices.length % PALETTE.length])
  const [error, setError] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const run = async (action: () => Promise<unknown>) => {
    setError(null)
    try {
      await action()
      onChanged()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong')
    }
  }

  const create = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    void run(async () => {
      await api.createDevice({ name: name.trim(), color })
      setName('')
      setColor(PALETTE[(devices.length + 1) % PALETTE.length])
    })
  }

  return (
    <aside className="panel">
      <h1>GPS Demo</h1>
      <form className="create" onSubmit={create}>
        <input
          aria-label="Device name"
          placeholder="New device name"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
        />
        <input aria-label="Device color" type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        <button type="submit" disabled={!name.trim()}>Add</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}

      <ul className="devices">
        {devices.length === 0 && <li className="empty">No devices yet. Add one, or start the simulator.</li>}
        {devices.map((d) => {
          const pos = latest.get(d.id)
          return (
            <li key={d.id} className={d.id === selectedId ? 'selected' : ''}>
              <span className="dot" style={{ background: d.color }} />
              {editingId === d.id ? (
                <form
                  className="rename"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void run(() => api.updateDevice(d.id, { name: editName.trim(), color: d.color, imei: d.imei }))
                    setEditingId(null)
                  }}
                >
                  <input aria-label="New name" value={editName} maxLength={60} onChange={(e) => setEditName(e.target.value)} autoFocus />
                  <button type="submit" disabled={!editName.trim()}>Save</button>
                  <button type="button" onClick={() => setEditingId(null)}>Cancel</button>
                </form>
              ) : (
                <button className="name" onClick={() => onSelect(d.id === selectedId ? null : d.id)} title="Show on map">
                  <strong>{d.name}</strong>
                  <small>
                    {pos ? `${pos.speedKmh?.toFixed(0) ?? '–'} km/h · ${timeAgo(pos.recordedAt, now)}` : 'no positions yet'}
                    {pos && isStale(pos.recordedAt, now) && (
                      <span className="badge stale" title={STALE_BADGE_TITLE}>stale</span>
                    )}
                  </small>
                </button>
              )}
              {editingId !== d.id && confirmId !== d.id && (
                <span className="actions">
                  <input
                    aria-label={`Color of ${d.name}`}
                    type="color"
                    value={d.color}
                    onChange={(e) => void run(() => api.updateDevice(d.id, { name: d.name, color: e.target.value, imei: d.imei }))}
                  />
                  <button onClick={() => { setEditingId(d.id); setEditName(d.name) }}>Rename</button>
                  <button onClick={() => setConfirmId(d.id)}>Delete</button>
                </span>
              )}
              {confirmId === d.id && (
                <span className="actions confirm">
                  Delete?
                  <button className="danger" onClick={() => { void run(() => api.deleteDevice(d.id)); setConfirmId(null); if (selectedId === d.id) onSelect(null) }}>Yes</button>
                  <button onClick={() => setConfirmId(null)}>No</button>
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </aside>
  )
}
