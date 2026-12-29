// HTTP helpers for the parity suite. The suite knows a base URL and nothing else about the app it judges.
import assert from 'node:assert/strict'

if (!process.env.BASE_URL) throw new Error('BASE_URL is required, for example BASE_URL=http://localhost:5080')
export const BASE = process.env.BASE_URL.replace(/\/$/, '')
export const UNKNOWN = '00000000-0000-4000-8000-000000000001'

export async function call(method, path, body, headers = {}) {
  const raw = typeof body === 'string'
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  })
  const text = await res.text()
  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim()
  return { status: res.status, type, headers: res.headers, text, json: /json$/.test(type) && text ? JSON.parse(text) : undefined }
}
export const get = (p) => call('GET', p)
export const post = (p, b, h) => call('POST', p, b, h)
export const put = (p, b) => call('PUT', p, b)
export const del = (p) => call('DELETE', p)

/** Success: exact status, JSON media type. Returns the parsed body. */
export function ok(res, status = 200) {
  assert.equal(res.status, status, res.text)
  assert.equal(res.type, 'application/json')
  return res.json
}
const TITLES = { 400: 'Validation', 404: 'NotFound', 409: 'Conflict', 415: 'Unsupported Media Type' }
/** Error: problem+json with the same status, title and detail. `type` and `traceId` are framework details and are not compared. */
export function problem(res, status, detail) {
  assert.equal(res.status, status, res.text)
  assert.equal(res.type, 'application/problem+json')
  assert.deepEqual({ title: res.json.title, status: res.json.status, detail: res.json.detail }, { title: TITLES[status], status, detail })
}
/** Timestamps are the same when they name the same millisecond. They must carry an offset, or clients would guess the time zone. */
export function instant(value) {
  assert.match(value, /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/)
  return Date.parse(value)
}

// Synthetic IMEIs, unique per run so the suite can share an app with other data.
let seq = Math.floor(Math.random() * 1e9) * 1000
export const newImei = () => '99' + String(++seq).padStart(13, '0')

const created = new Set()
export async function newDevice(input = {}) {
  const res = await post('/api/devices', { name: 'Parity', color: '#1e88e5', ...input })
  const device = ok(res, 201)
  created.add(device.id)
  return device
}
export const cleanUp = async () => { for (const id of created) await del(`/api/devices/${id}`) }
