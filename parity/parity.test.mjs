// The behaviour both Java apps must share. Every test was proven against the .NET reference first.
// Run: node scripts/parity.mjs --url http://localhost:5080
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { BASE, UNKNOWN, call, cleanUp, del, get, instant, newDevice, newImei, ok, post, problem, put } from './client.mjs'

after(cleanUp)
const INGEST = '/api/ingest/positions'
const BAD_DEVICE = 'Invalid device payload: body must be a JSON object.'
const BAD_NAME = 'Name is required and must be at most 60 characters.'
const BAD_COLOR = 'Color must be a hex value like #1e88e5.'
const BAD_IMEI = 'IMEI must be exactly 15 digits.'
const BAD_SHAPE = 'Invalid position payload: body does not match the expected shape.'
const BAD_TYPE = 'Content-Type must be application/json.'
const missing = (id) => `Device ${id} not found.`
const trail = async (id, q = '') => ok(await get(`/api/devices/${id}/positions${q}`))
const latest = async (...ids) => ok(await get('/api/positions/latest')).filter((p) => ids.includes(p.deviceId))
const at = (minutes) => new Date(Date.UTC(2026, 0, 1, 0, minutes)).toISOString()

test('Health.returns_ok', async () => assert.deepEqual(ok(await get('/health')), { status: 'ok' }))

// ---- Devices ----
test('Devices.create_returns_the_device_and_its_location', async () => {
  const before = Date.now(), imei = newImei()
  const res = await post('/api/devices', { name: 'Bus 101', color: '#e6194b', imei })
  const d = ok(res, 201)
  assert.match(d.id, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
  assert.deepEqual(d, { id: d.id, name: 'Bus 101', imei, color: '#e6194b', createdAt: d.createdAt })
  assert.ok(Math.abs(instant(d.createdAt) - before) < 60_000)
  // Location may be relative or absolute; it has to lead to the device.
  assert.equal(new URL(res.headers.get('location'), BASE).pathname, `/api/devices/${d.id}`)
  const read = ok(await get(`/api/devices/${d.id}`))
  assert.deepEqual({ ...read, createdAt: instant(read.createdAt) }, { ...d, createdAt: instant(d.createdAt) })
  assert.equal((await del(`/api/devices/${d.id}`)).status, 204)
})
test('Devices.create_normalizes_input', async () => {
  const imei = newImei()
  const d = await newDevice({ name: '  Truck 7 ', color: '#ABCDEF', imei: ` ${imei} ` })
  assert.deepEqual([d.name, d.color, d.imei], ['Truck 7', '#abcdef', imei])
})
test('Devices.missing_or_blank_imei_is_an_explicit_null', async () => {
  for (const input of [{}, { imei: null }, { imei: '' }, { imei: '   ' }]) {
    const d = await newDevice(input)
    assert.ok('imei' in d, 'the field must be present'); assert.equal(d.imei, null)
  }
})
test('Devices.names_keep_accents_and_emoji', async () => {
  const d = await newDevice({ name: 'Camión Ñandú 🚚' })
  assert.equal(ok(await get(`/api/devices/${d.id}`)).name, 'Camión Ñandú 🚚')
})
test('Devices.name_length_limit_is_60', async () => {
  assert.equal((await newDevice({ name: ` ${'x'.repeat(60)} ` })).name.length, 60)
  problem(await post('/api/devices', { name: 'x'.repeat(61), color: '#1e88e5' }), 400, BAD_NAME)
})
test('Devices.create_rejects_invalid_fields', async () => {
  const good = { name: 'A', color: '#1e88e5' }
  for (const name of [undefined, null, '', '   ']) problem(await post('/api/devices', { ...good, name }), 400, BAD_NAME)
  for (const color of [undefined, null, '', 'red', '#abc', '#12345g', '1e88e5', '#1e88e5ff']) problem(await post('/api/devices', { ...good, color }), 400, BAD_COLOR)
  for (const imei of ['12345678901234', '1234567890123456', '12345678901234x']) problem(await post('/api/devices', { ...good, imei }), 400, BAD_IMEI)
})
test('Devices.create_reports_the_first_invalid_field', async () =>
  problem(await post('/api/devices', { name: '', color: 'red', imei: 'x' }), 400, BAD_NAME))
test('Devices.create_rejects_bodies_that_are_not_a_device', async () => {
  for (const body of ['', '{bad', '{"name":"A","color":"#1e88e5"} junk', 'null', '[]', '"x"', '{"name":5,"color":"#1e88e5"}']) problem(await post('/api/devices', body), 400, BAD_DEVICE)
})
test('Devices.writes_require_json_content_type', async () => {
  const body = '{"name":"A","color":"#1e88e5"}', text = { 'Content-Type': 'text/plain' }
  problem(await post('/api/devices', body, text), 415, BAD_TYPE)
  problem(await call('PUT', `/api/devices/${UNKNOWN}`, body, text), 415, BAD_TYPE)
  problem(await post(INGEST, '[]', text), 415, BAD_TYPE)
})
test('Devices.json_content_type_may_name_a_charset', async () => {
  const type = { 'Content-Type': 'application/json;charset=utf-8' }
  const d = await newDevice()
  assert.equal(ok(await call('PUT', `/api/devices/${d.id}`, '{"name":"Ñ","color":"#1e88e5"}', type)).name, 'Ñ')
  assert.equal((await post(INGEST, { deviceId: d.id, lat: 1, lng: 1 }, type)).status, 202)
})
test('Devices.duplicate_imei_conflicts', async () => {
  const imei = newImei(), a = await newDevice({ imei }), b = await newDevice()
  const detail = `IMEI ${imei} is already registered.`
  problem(await post('/api/devices', { name: 'C', color: '#1e88e5', imei }), 409, detail)
  problem(await put(`/api/devices/${b.id}`, { name: 'B', color: '#1e88e5', imei }), 409, detail)
  assert.equal(ok(await put(`/api/devices/${a.id}`, { name: 'A', color: '#1e88e5', imei })).imei, imei, 'a device can keep its own IMEI')
  await del(`/api/devices/${a.id}`)
  assert.equal((await newDevice({ imei })).imei, imei, 'deleting a device frees its IMEI')
})
test('Devices.list_is_oldest_first', async () => {
  const mine = []
  for (const name of ['c', 'a', 'b']) { mine.push((await newDevice({ name })).id); await new Promise((r) => setTimeout(r, 5)) }
  assert.deepEqual(ok(await get('/api/devices')).map((d) => d.id).filter((id) => mine.includes(id)), mine)
})
test('Devices.update_replaces_fields_and_keeps_identity', async () => {
  const d = await newDevice({ imei: newImei() })
  const u = ok(await put(`/api/devices/${d.id}`, { name: ' New ', color: '#FFFFFF' }))
  assert.deepEqual({ ...u, createdAt: instant(u.createdAt) }, { id: d.id, name: 'New', imei: null, color: '#ffffff', createdAt: instant(d.createdAt) })
  const read = ok(await get(`/api/devices/${d.id}`))
  assert.deepEqual({ ...read, createdAt: instant(read.createdAt) }, { ...u, createdAt: instant(u.createdAt) })
})
test('Devices.update_checks_the_body_before_the_id', async () => {
  problem(await put(`/api/devices/${UNKNOWN}`, '{bad'), 400, BAD_DEVICE)
  problem(await put(`/api/devices/${UNKNOWN}`, { name: '', color: '#1e88e5' }), 400, BAD_NAME)
  problem(await put(`/api/devices/${UNKNOWN}`, { name: 'A', color: '#1e88e5' }), 404, missing(UNKNOWN))
})
test('Devices.unknown_id_is_not_found', async () => {
  problem(await get(`/api/devices/${UNKNOWN}`), 404, missing(UNKNOWN))
  problem(await del(`/api/devices/${UNKNOWN}`), 404, missing(UNKNOWN))
  problem(await get(`/api/devices/${UNKNOWN}/positions`), 404, missing(UNKNOWN))
})
test('Devices.malformed_id_is_404_not_400', async () => {
  assert.equal((await get('/api/devices/not-a-guid')).status, 404)
  assert.equal((await put('/api/devices/not-a-guid', { name: 'A', color: '#1e88e5' })).status, 404)
  assert.equal((await del('/api/devices/not-a-guid')).status, 404)
  assert.equal((await get('/api/devices/not-a-guid/positions')).status, 404)
})
test('Devices.unsupported_method_is_405', async () => assert.equal((await call('PATCH', '/api/devices')).status, 405))
test('Devices.delete_removes_the_device_and_its_positions', async () => {
  const d = await newDevice()
  await post(INGEST, { deviceId: d.id, lat: 1, lng: 1 })
  const res = await del(`/api/devices/${d.id}`)
  assert.deepEqual([res.status, res.text], [204, ''])
  problem(await get(`/api/devices/${d.id}`), 404, missing(d.id))
  problem(await get(`/api/devices/${d.id}/positions`), 404, missing(d.id))
  assert.deepEqual(await latest(d.id), [])
  problem(await del(`/api/devices/${d.id}`), 404, missing(d.id))
})

// ---- Ingest ----
test('Ingest.single_position_is_accepted_with_no_body', async () => {
  const d = await newDevice()
  const res = await post(INGEST, { deviceId: d.id, lat: 13.6929, lng: -89.2182, speedKmh: 42.5, heading: 359.9, recordedAt: at(0) })
  assert.deepEqual([res.status, res.text], [202, ''])
  const [p] = await trail(d.id)
  assert.deepEqual(p, { deviceId: d.id, lat: 13.6929, lng: -89.2182, speedKmh: 42.5, heading: 359.9, recordedAt: p.recordedAt, receivedAt: p.receivedAt })
  assert.equal(instant(p.recordedAt), Date.parse(at(0)))
  assert.ok(Math.abs(instant(p.receivedAt) - Date.now()) < 60_000)
})
test('Ingest.optional_fields_default', async () => {
  const d = await newDevice()
  await post(INGEST, { deviceId: d.id, lat: 0, lng: 0 })
  const [p] = await trail(d.id)
  assert.ok('speedKmh' in p && 'heading' in p, 'null fields must be present')
  assert.deepEqual([p.speedKmh, p.heading], [null, null])
  assert.equal(instant(p.recordedAt), instant(p.receivedAt), 'recordedAt defaults to the time of arrival')
  assert.equal((await post(INGEST, { deviceId: d.id, lat: 0, lng: 0, speedKmh: null, heading: null, recordedAt: null })).status, 202, 'an explicit null is the same as leaving the field out')
  const [q] = await trail(d.id)
  assert.deepEqual([q.speedKmh, q.heading, instant(q.recordedAt)], [null, null, instant(q.receivedAt)])
})
test('Ingest.offsets_are_understood', async () => {
  const d = await newDevice()
  await post(INGEST, { deviceId: d.id, lat: 0, lng: 0, recordedAt: '2025-06-01T06:00:00.123-06:00' })
  assert.equal(instant((await trail(d.id))[0].recordedAt), Date.UTC(2025, 5, 1, 12, 0, 0, 123))
})
test('Ingest.accepts_boundary_values', async () => {
  const d = await newDevice()
  for (const p of [{ lat: 90, lng: 180 }, { lat: -90, lng: -180 }, { lat: 0, lng: 0, speedKmh: 0, heading: 0 }]) assert.equal((await post(INGEST, { deviceId: d.id, ...p })).status, 202)
  assert.equal((await post(INGEST, { deviceId: d.id, lat: 0, lng: 0, recordedAt: new Date(Date.now() + 4 * 60_000).toISOString() })).status, 202)
})
test('Ingest.rejects_out_of_range_values', async () => {
  const d = await newDevice()
  for (const [bad, detail] of [
    [{ lat: 90.0001 }, 'lat must be between -90 and 90.'], [{ lat: -90.0001 }, 'lat must be between -90 and 90.'],
    [{ lng: 180.0001 }, 'lng must be between -180 and 180.'], [{ lng: -180.0001 }, 'lng must be between -180 and 180.'],
    [{ speedKmh: -0.1 }, 'speedKmh must be >= 0.'],
    [{ heading: 360 }, 'heading must be in [0, 360).'], [{ heading: -0.1 }, 'heading must be in [0, 360).'],
    [{ recordedAt: new Date(Date.now() + 6 * 60_000).toISOString() }, 'recordedAt is too far in the future.'],
  ]) problem(await post(INGEST, { deviceId: d.id, lat: 0, lng: 0, ...bad }), 400, detail)
  assert.deepEqual(await trail(d.id), [])
})
test('Ingest.unknown_device_is_not_found', async () => problem(await post(INGEST, { deviceId: UNKNOWN, lat: 0, lng: 0 }), 404, missing(UNKNOWN)))
test('Ingest.missing_device_id_reads_as_the_zero_id', async () =>
  problem(await post(INGEST, {}), 404, missing('00000000-0000-0000-0000-000000000000')))
test('Ingest.rejects_malformed_bodies', async () => {
  for (const [body, detail] of [
    ['', 'Invalid position payload: body must be valid JSON.'], ['{bad', 'Invalid position payload: body must be valid JSON.'], ['[] junk', 'Invalid position payload: body must be valid JSON.'],
    ['null', 'Invalid position payload: body must not be null.'], ['"x"', BAD_SHAPE], ['5', BAD_SHAPE],
    ['{"deviceId":"zzz","lat":1,"lng":1}', BAD_SHAPE], [`{"deviceId":"${UNKNOWN}","lat":"north","lng":1}`, BAD_SHAPE],
    ['[]', 'At least one position is required.'], ['[null]', 'Invalid position payload: array items must not be null.'],
  ]) problem(await post(INGEST, body), 400, detail)
})
test('Ingest.rejects_nulls_and_wrong_types_without_storing_anything', async () => {
  const d = await newDevice(), good = { deviceId: d.id, lat: 1, lng: 1 }
  for (const bad of [
    { deviceId: null }, { lat: null }, { lng: null }, { lng: 'east' }, { speedKmh: 'fast' }, { heading: true },
    { recordedAt: 'yesterday' }, { recordedAt: '' }, { recordedAt: 1767225600000 }, { recordedAt: '2025-02-30T06:00:00Z' },
  ]) problem(await post(INGEST, { ...good, ...bad }), 400, BAD_SHAPE)
  problem(await post(INGEST, JSON.stringify(good) + ' junk'), 400, 'Invalid position payload: body must be valid JSON.')
  assert.deepEqual(await trail(d.id), [])
})
test('Ingest.checks_the_values_before_the_device', async () => {
  const bad = { deviceId: UNKNOWN, lat: 91, lng: 0 }, error = 'lat must be between -90 and 90.'
  problem(await post(INGEST, bad), 400, error)
  assert.deepEqual(ok(await post(INGEST, [bad])).items, [{ index: 0, deviceId: UNKNOWN, accepted: false, errorKind: 0, error }])
})
test('Ingest.one_bad_item_does_not_reject_the_batch', async () => {
  const d = await newDevice()
  const res = ok(await post(INGEST, [{ deviceId: d.id, lat: 1, lng: 1 }, { deviceId: d.id, lat: 91, lng: 0 }, { deviceId: UNKNOWN, lat: 1, lng: 1 }, { deviceId: d.id, lat: 2, lng: 2 }]))
  // errorKind is a number on the wire: 0 validation, 1 not found.
  assert.deepEqual(res, { accepted: 2, rejected: 2, items: [
    { index: 0, deviceId: d.id, accepted: true, errorKind: null, error: null },
    { index: 1, deviceId: d.id, accepted: false, errorKind: 0, error: 'lat must be between -90 and 90.' },
    { index: 2, deviceId: UNKNOWN, accepted: false, errorKind: 1, error: missing(UNKNOWN) },
    { index: 3, deviceId: d.id, accepted: true, errorKind: null, error: null },
  ] })
  assert.deepEqual((await trail(d.id)).map((p) => p.lat), [2, 1])
})
test('Ingest.a_null_or_malformed_item_rejects_the_whole_batch', async () => {
  const d = await newDevice(), good = { deviceId: d.id, lat: 1, lng: 1 }
  problem(await post(INGEST, [good, null]), 400, 'Invalid position payload: array items must not be null.')
  problem(await post(INGEST, [good, { ...good, lat: 'x' }]), 400, BAD_SHAPE)
  assert.deepEqual(await trail(d.id), [])
})
test('Ingest.batch_limit_is_100', async () => {
  const d = await newDevice(), batch = (n) => Array.from({ length: n }, () => ({ deviceId: d.id, lat: 0, lng: 0 }))
  problem(await post(INGEST, batch(101)), 400, 'Batch size must be at most 100.')
  assert.deepEqual(await trail(d.id), [])
  assert.equal(ok(await post(INGEST, batch(100))).accepted, 100)
})
test('Ingest.parallel_batches_lose_nothing', async () => {
  const d = await newDevice()
  await Promise.all(Array.from({ length: 20 }, async (_, i) =>
    assert.equal(ok(await post(INGEST, Array.from({ length: 5 }, (_, j) => ({ deviceId: d.id, lat: 0, lng: i * 5 + j })))).accepted, 5)))
  assert.deepEqual((await trail(d.id, '?limit=200')).map((p) => p.lng).sort((a, b) => a - b), Array.from({ length: 100 }, (_, i) => i))
})

// ---- Read models ----
test('Latest.goes_by_recorded_time_not_arrival', async () => {
  const d = await newDevice({ name: 'Late', color: '#00ff00' })
  await post(INGEST, [{ deviceId: d.id, lat: 1, lng: 1, recordedAt: at(10) }, { deviceId: d.id, lat: 2, lng: 2, recordedAt: at(5) }])
  const [p, ...rest] = await latest(d.id)
  assert.equal(rest.length, 0)
  assert.deepEqual({ ...p, recordedAt: instant(p.recordedAt) }, { deviceId: d.id, deviceName: 'Late', color: '#00ff00', lat: 1, lng: 1, speedKmh: null, heading: null, recordedAt: Date.parse(at(10)) })
})
test('Latest.is_sorted_by_name_ignoring_case_and_skips_silent_devices', async () => {
  const b = await newDevice({ name: 'bravo' }), c = await newDevice({ name: 'Charlie' }), a = await newDevice({ name: 'Alpha' }), silent = await newDevice({ name: 'Aaa' })
  await post(INGEST, [b, c, a].map((d) => ({ deviceId: d.id, lat: 0, lng: 0 })))
  assert.deepEqual((await latest(a.id, b.id, c.id, silent.id)).map((p) => p.deviceName), ['Alpha', 'bravo', 'Charlie'])
})
test('Latest.reflects_device_updates', async () => {
  const d = await newDevice({ name: 'Old' })
  await post(INGEST, { deviceId: d.id, lat: 0, lng: 0 })
  await put(`/api/devices/${d.id}`, { name: 'Renamed', color: '#123456' })
  const [p] = await latest(d.id)
  assert.deepEqual([p.deviceName, p.color], ['Renamed', '#123456'])
})
test('Trail.goes_by_arrival_newest_first', async () => {
  const d = await newDevice()
  await post(INGEST, [{ deviceId: d.id, lat: 1, lng: 0, recordedAt: at(10) }, { deviceId: d.id, lat: 2, lng: 0, recordedAt: at(5) }])
  await post(INGEST, { deviceId: d.id, lat: 3, lng: 0, recordedAt: at(1) })
  assert.deepEqual((await trail(d.id)).map((p) => p.lat), [3, 2, 1])
})
test('Trail.limit_defaults_to_50_and_history_is_capped_at_200', async () => {
  const d = await newDevice()
  for (const start of [0, 70, 140]) ok(await post(INGEST, Array.from({ length: 70 }, (_, i) => ({ deviceId: d.id, lat: 0, lng: (start + i) / 10 }))))
  const lngs = async (q) => (await trail(d.id, q)).map((p) => Math.round(p.lng * 10))
  assert.deepEqual(await lngs(''), Array.from({ length: 50 }, (_, i) => 209 - i))
  assert.deepEqual(await lngs('?limit=1'), [209])
  assert.deepEqual(await lngs('?limit=200'), Array.from({ length: 200 }, (_, i) => 209 - i))
})
test('Trail.latest_forgets_positions_that_left_the_history', async () => {
  const d = await newDevice()
  await post(INGEST, { deviceId: d.id, lat: 9, lng: 9, recordedAt: at(60) })
  for (let k = 0; k < 2; k++) await post(INGEST, Array.from({ length: 100 }, () => ({ deviceId: d.id, lat: 1, lng: 1, recordedAt: at(1) })))
  assert.equal((await latest(d.id))[0].lat, 1)
})
test('Trail.rejects_invalid_limits', async () => {
  const d = await newDevice()
  for (const n of [0, -1, 201]) problem(await get(`/api/devices/${d.id}/positions?limit=${n}`), 400, 'limit must be between 1 and 200.')
  assert.equal((await get(`/api/devices/${d.id}/positions?limit=abc`)).status, 400)
  problem(await get(`/api/devices/${UNKNOWN}/positions?limit=0`), 400, 'limit must be between 1 and 200.')
})

// ---- Browser access ----
test('Cors.only_the_web_app_origin_is_allowed', async () => {
  const preflight = (Origin) => call('OPTIONS', '/api/devices', undefined, { Origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' })
  const good = await preflight('http://localhost:5173')
  assert.ok(good.status === 200 || good.status === 204)
  assert.equal(good.headers.get('access-control-allow-origin'), 'http://localhost:5173')
  assert.match(good.headers.get('access-control-allow-methods'), /POST/)
  assert.match(good.headers.get('access-control-allow-headers').toLowerCase(), /content-type/)
  assert.equal((await preflight('http://evil.example')).headers.get('access-control-allow-origin'), null)
  assert.equal((await call('GET', '/api/devices', undefined, { Origin: 'http://localhost:5173' })).headers.get('access-control-allow-origin'), 'http://localhost:5173')
})
test('Cors.the_web_app_can_edit_and_delete', async () => {
  for (const method of ['PUT', 'DELETE']) {
    const res = await call('OPTIONS', `/api/devices/${UNKNOWN}`, undefined, { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': 'content-type' })
    assert.ok(res.status === 200 || res.status === 204)
    assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:5173')
    assert.match(res.headers.get('access-control-allow-methods'), new RegExp(`\\b${method}\\b`))
  }
})
test('Cors.the_web_app_can_read_errors', async () => {
  const Origin = 'http://localhost:5173', readable = (res) => assert.equal(res.headers.get('access-control-allow-origin'), Origin)
  const missingDevice = await call('GET', `/api/devices/${UNKNOWN}`, undefined, { Origin })
  problem(missingDevice, 404, missing(UNKNOWN)); readable(missingDevice)
  const invalid = await call('POST', '/api/devices', '{bad', { Origin })
  problem(invalid, 400, BAD_DEVICE); readable(invalid)
})

// ---- Simultaneous requests ----
const rounds = (n, run) => Promise.all(Array.from({ length: n }, run))
const full = (d, extra = {}) => Array.from({ length: 100 }, () => ({ deviceId: d.id, lat: 1, lng: 1, ...extra }))
test('Parallel.batches_naming_devices_in_any_order_all_succeed', async () => {
  const a = await newDevice(), b = await newDevice()
  for (const d of [a, a, b, b]) ok(await post(INGEST, full(d)))
  const few = (d) => full(d).slice(0, 5)
  for (let k = 0; k < 8; k++) {
    const all = await rounds(6, (_, i) => post(INGEST, i % 2 ? [...few(a), ...few(b)] : [...few(b), ...few(a)]))
    assert.deepEqual(all.map((r) => ok(r).accepted), Array(6).fill(10))
  }
})
test('Parallel.batches_keep_only_the_last_200_positions', async () => {
  for (let k = 0; k < 8; k++) {
    const d = await newDevice()
    ok(await post(INGEST, full(d, { lat: 9, recordedAt: at(60) })))
    for (const r of await rounds(3, () => post(INGEST, full(d, { recordedAt: at(1) })))) ok(r)
    assert.equal((await latest(d.id))[0].lat, 1, 'the first 100 have left the history')
  }
})
test('Parallel.a_device_can_be_deleted_while_it_reports', async () => {
  for (let k = 0; k < 20; k++) {
    const d = await newDevice()
    ok(await post(INGEST, full(d))); ok(await post(INGEST, full(d)))
    const reports = rounds(3, () => post(INGEST, full(d).slice(0, 3)))
    await new Promise((r) => setTimeout(r, k % 10))
    assert.equal((await del(`/api/devices/${d.id}`)).status, 204)
    for (const r of await reports) ok(r)
    problem(await get(`/api/devices/${d.id}`), 404, missing(d.id))
    assert.deepEqual(await latest(d.id), [])
  }
})
test('Parallel.a_lost_race_with_a_delete_is_not_a_server_error', async () => {
  for (let k = 0; k < 20; k++) {
    const d = await newDevice(), e = await newDevice()
    const both = await rounds(2, () => del(`/api/devices/${d.id}`))
    assert.ok(both.some((r) => r.status === 204)); for (const r of both) if (r.status !== 204) problem(r, 404, missing(d.id))
    const [u, x] = await Promise.all([put(`/api/devices/${e.id}`, { name: 'New', color: '#1e88e5' }), del(`/api/devices/${e.id}`)])
    assert.equal(x.status, 204); if (u.status !== 200) problem(u, 404, missing(e.id))
  }
})
