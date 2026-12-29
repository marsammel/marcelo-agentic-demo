#!/usr/bin/env node
// Moves devices around San Salvador and reports the same positions to one or several apps, so their maps can be compared.
//   node simulator/simulator.mjs --api http://localhost:7001
//   node simulator/simulator.mjs --api http://localhost:7001,http://localhost:8080 --speedup 20
import { parseArgs } from 'node:util'

const { values: o } = parseArgs({ options: {
  api: { type: 'string', default: process.env.API ?? 'http://localhost:7001' },
  interval: { type: 'string', default: '2' }, speedup: { type: 'string', default: '10' },
} })
const apis = o.api.split(',').map((a) => a.trim().replace(/\/$/, '')), interval = Math.max(0.5, +o.interval)
const CENTER = { lat: 13.6929, lng: -89.2182 }, MAX_KM = 12, KM_PER_DEG = 111.32
const FLEET = [['Bus 101', '#e6194b'], ['Truck 7', '#4363d8'], ['Van 23', '#3cb44b']]
const rad = (d) => d * Math.PI / 180, norm = (d) => ((d % 360) + 360) % 360, jitter = (n) => (Math.random() - 0.5) * n

const walkers = new Map() // by device name, so the same vehicle has the same position in every app
function step(w) {
  w.heading = norm(w.heading + jitter(50))
  w.speed = Math.min(60, Math.max(20, w.speed + jitter(10)))
  const dy = (CENTER.lat - w.lat) * KM_PER_DEG, dx = (CENTER.lng - w.lng) * KM_PER_DEG * Math.cos(rad(CENTER.lat))
  if (Math.hypot(dx, dy) > MAX_KM) w.heading = norm(Math.atan2(dx, dy) * 180 / Math.PI + jitter(30))
  const km = w.speed * interval * +o.speedup / 3600
  w.lat += km * Math.cos(rad(w.heading)) / KM_PER_DEG
  w.lng += km * Math.sin(rad(w.heading)) / (KM_PER_DEG * Math.cos(rad(w.lat)))
}
async function call(api, path, body) {
  const res = await fetch(api + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`${path} answered ${res.status}`)
  return res.json()
}
const started = new Set()
async function report(api, devices, recordedAt) {
  const batch = devices.map((d) => { const w = walkers.get(d.name); return { deviceId: d.id, lat: +w.lat.toFixed(6), lng: +w.lng.toFixed(6), speedKmh: +w.speed.toFixed(1), heading: norm(+w.heading.toFixed(1)), recordedAt } })
  let accepted = 0
  for (let i = 0; i < batch.length; i += 100) accepted += (await call(api, '/api/ingest/positions', batch.slice(i, i + 100))).accepted
  return accepted
}
async function list(api) {
  let devices = await call(api, '/api/devices')
  if (!started.has(api)) {
    if (!devices.length) { for (const [name, color] of FLEET) await call(api, '/api/devices', { name, color }); devices = await call(api, '/api/devices') }
    started.add(api)
  }
  return devices
}
console.log(`Simulator -> ${apis.join(', ')} every ${interval}s, speed x${o.speedup}. Ctrl+C to stop.`)
for (;;) {
  const now = new Date().toISOString()
  const lists = await Promise.allSettled(apis.map(list))
  for (const name of new Set(lists.flatMap((l) => l.value ?? []).map((d) => d.name))) {
    if (!walkers.has(name)) walkers.set(name, { lat: CENTER.lat + jitter(0.06), lng: CENTER.lng + jitter(0.06), heading: Math.random() * 360, speed: 40 })
    step(walkers.get(name))
  }
  const results = await Promise.allSettled(lists.map(async (l, i) => { if (l.reason) throw l.reason; return report(apis[i], l.value, now) }))
  console.log(now.slice(11, 19), results.map((r, i) => `${apis[i]}: ${r.reason ? r.reason.message : `${r.value} sent`}`).join(' | '))
  await new Promise((r) => setTimeout(r, interval * 1000))
}
