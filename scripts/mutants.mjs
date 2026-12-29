#!/usr/bin/env node
// Tests the parity suite itself: breaks the .NET reference in one way at a time and checks that the suite notices.
// Works on a temporary copy. Needs the .NET 10 SDK and marcelo-gps-demo next to this repo.
//   node scripts/mutants.mjs            writes docs/parity-proof.md
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ROOT } from './lib.mjs'

const source = path.resolve(ROOT, process.env.GPS_DEMO ?? '../marcelo-gps-demo')
const APP = 'src/backend/Gps.Application/', MEM = 'src/backend/Gps.Infrastructure.InMemory/InMemoryAdapters.cs', API = 'src/backend/Gps.Api/'
const DEV = APP + 'DeviceService.cs', POS = APP + 'PositionService.cs', RULES = 'src/backend/Gps.Domain/Model.cs', HTTP = API + 'GpsHttp.cs', ROUTES = API + 'GpsApi.cs'
const LOCAL = 'src/backend/hosts/Gps.Host.Local/Program.cs'
const JSON_OPT = (x) => ['var app = builder.Build();', `builder.Services.ConfigureHttpJsonOptions(o => ${x}); var app = builder.Build();`]
const MUTANTS = [
  ['Enum written as a name, as Jackson does', LOCAL, ...JSON_OPT('o.SerializerOptions.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter())')],
  ['Null fields left out of the JSON', LOCAL, ...JSON_OPT('o.SerializerOptions.DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull')],
  ['Malformed id answers 400, as Spring does', ROUTES, 'api.MapGet("/devices/{id:guid}", async', 'api.MapGet("/devices/{id}", async'],
  ['Colour not lower-cased', DEV, 'input.Color!.ToLowerInvariant(), clock', 'input.Color!, clock'],
  ['Name not trimmed', DEV, 'input.Name!.Trim(), imei', 'input.Name!, imei'],
  ['Name limit off by one', RULES, 'MaxNameLength = 60', 'MaxNameLength = 61'],
  ['Heading accepts 360', RULES, 'heading < 360', 'heading <= 360'],
  ['Latitude 90 rejected', RULES, '>= -90 and <= 90', '>= -90 and < 90'],
  ['Future positions accepted', RULES, 'FromMinutes(5)', 'FromMinutes(500)'],
  ['PUT checks the id before the body', DEV, 'if (Validate(input) is { } invalid) return invalid;\n        if (await devices.GetAsync(id, ct) is not { } existing)\n            return Result<Device>.Fail(ErrorKind.NotFound, $"Device {id} not found.");', 'if (await devices.GetAsync(id, ct) is not { } existing)\n            return Result<Device>.Fail(ErrorKind.NotFound, $"Device {id} not found.");\n        if (Validate(input) is { } invalid) return invalid;'],
  ['A device conflicts with its own IMEI', DEV, ' && other.Id != id', ''],
  ['Deleting a device keeps its positions', DEV, 'await positions.RemoveDeviceAsync(id, ct);', '', 'equivalent'],
  ['Batch limit off by one', POS, 'MaxBatchSize = 100', 'MaxBatchSize = 101'],
  ['Trail limit off by one', POS, 'MaxTrailLimit = 200', 'MaxTrailLimit = 201'],
  ['Default trail length changed', ROUTES, 'limit ?? 50', 'limit ?? 51'],
  ['History keeps 201 positions', ROUTES, 'capacityPerDevice: 200', 'capacityPerDevice: 201'],
  ['Latest goes by arrival', MEM, 'best is null || p.RecordedAt > best.RecordedAt', 'p.ReceivedAt >= (best?.ReceivedAt ?? default)'],
  ['Latest sorted with case', POS, 'StringComparer.OrdinalIgnoreCase', 'StringComparer.Ordinal'],
  ['Devices listed newest first', MEM, 'OrderBy(d => d.CreatedAt)', 'OrderByDescending(d => d.CreatedAt)'],
  ['Lost updates under parallel writes', MEM, 'lock (_gate)\n            {\n                _buffer[_next] = p;', '{\n                var n = _next; System.Threading.Thread.Sleep(1); _next = n;\n                _buffer[_next] = p;'],
  ['Wrong content type accepted', HTTP, 'if (request.HasJsonContentType())', 'if (true)'],
  ['Error detail reworded', HTTP, 'body must be a JSON object.', 'the body must be a JSON object.'],
  ['CORS open to every origin', LOCAL, '.WithOrigins(builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? ["http://localhost:5173"])', '.AllowAnyOrigin()'],
]

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'mutants-'))
for (const f of ['src/backend', 'Directory.Build.props']) fs.cpSync(path.join(source, f), path.join(work, f), { recursive: true, filter: (p) => !/[\\/](bin|obj)$/.test(p) })
const url = 'http://127.0.0.1:5098', out = path.join(work, 'out')
const build = () => spawnSync('dotnet', ['build', 'src/backend/hosts/Gps.Host.Local', '-v', 'q', '-nologo', '-o', out], { cwd: work, encoding: 'utf8' })
const suite = () => {
  const r = spawnSync(process.execPath, ['scripts/parity.mjs', '--url', url, '--label', 'mutant', '--wait', '30', '--start', `dotnet "${path.join(out, 'Gps.Host.Local.dll')}" --urls ${url}`], { cwd: ROOT, encoding: 'utf8' })
  const report = path.join(ROOT, 'parity/junit-reports/mutant.xml')
  if (!fs.existsSync(report)) throw new Error(`the suite did not run: ${r.stderr}`)
  const xml = fs.readFileSync(report, 'utf8'); fs.unlinkSync(report)
  const failed = [...xml.matchAll(/<testcase name="([^"]*)"[^>]*>\s*<failure/g)].map((m) => m[1])
  return { status: r.status, failed }
}
const check = (b) => { if (b.status !== 0) throw new Error(`build failed:\n${b.stdout}`) }

check(build())
if (suite().status !== 0) throw new Error('The suite must pass on the unchanged app first.')
console.log('baseline: pass')
const rows = []
for (const [name, file, from, to, note] of MUTANTS) {
  const f = path.join(work, file), raw = fs.readFileSync(f, 'utf8'), text = raw.replace(/\r\n/g, '\n')
  if (text.split(from).length !== 2) throw new Error(`mutant "${name}" no longer matches the source`)
  fs.writeFileSync(f, text.replace(from, () => to))
  try { check(build()); const r = suite(); rows.push({ name, note, ...r }) } finally { fs.writeFileSync(f, raw) }
  const r = rows.at(-1)
  console.log(`${r.status ? 'caught ' : 'MISSED '} ${name}${r.failed.length ? ` (${r.failed.length})` : ''}`)
}
fs.rmSync(work, { recursive: true, force: true })
const real = rows.filter((r) => !r.note), caught = real.filter((r) => r.status)
if (process.argv.includes('--no-write')) process.exit(caught.length === real.length ? 0 : 1)
fs.writeFileSync(path.join(ROOT, 'docs/parity-proof.md'), `# Can the parity suite fail?

Generated by \`node scripts/mutants.mjs\`. Each row breaks the .NET reference in one way and runs the whole suite against it.

**Caught ${caught.length} of ${real.length}.** The breaks were chosen by hand, mostly from mistakes a Java port could make, so this shows the suite is sensitive to them. It isn't a coverage figure.

| Break | Result | Tests that noticed |
|---|---|---|
${rows.map((r) => `| ${r.name} | ${r.status ? 'caught' : r.note ? 'not visible over HTTP: ids are never reused' : '**missed**'} | ${r.failed.join(', ')} |`).join('\n')}
`)
process.exit(caught.length === real.length ? 0 : 1)
