#!/usr/bin/env node
// Runs the parity suite against one app.
//   node scripts/parity.mjs --url http://localhost:7001                        an app that is already running
//   node scripts/parity.mjs --url http://127.0.0.1:5099 --start "<command>"    start it, test it, stop it
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { ROOT } from './lib.mjs'

const { values: o } = parseArgs({ options: { url: { type: 'string' }, start: { type: 'string' }, label: { type: 'string', default: 'app' }, wait: { type: 'string', default: '120' } } })
const die = (m) => { console.error(m); process.exit(1) }
if (!o.url) die('--url is required')
const up = async () => { try { return (await fetch(`${o.url}/health`, { signal: AbortSignal.timeout(2000) })).ok } catch { return false } }

let app
if (o.start) {
  // Otherwise the suite could pass against an old process that was left running.
  if (await up()) die(`Something already answers on ${o.url}. Stop it first.`)
  app = spawn(o.start, { cwd: ROOT, shell: true, detached: process.platform !== 'win32', stdio: ['ignore', 'ignore', 'inherit'] })
}
const stop = () => {
  if (!app || app.exitCode !== null) return
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(app.pid), '/t', '/f'], { stdio: 'ignore' })
  else try { process.kill(-app.pid, 'SIGTERM') } catch { /* already gone */ }
}
process.on('exit', stop)
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1))

const deadline = Date.now() + (o.start ? +o.wait * 1000 : 0)
while (!(await up())) {
  if (app && app.exitCode !== null) die(`The app stopped before it was ready (exit ${app.exitCode}).`)
  if (Date.now() >= deadline) die(`No healthy app on ${o.url}.`)
  await new Promise((r) => setTimeout(r, 500))
}
const reports = path.join(ROOT, 'parity/junit-reports')
fs.mkdirSync(reports, { recursive: true })
const { status } = spawnSync(process.execPath, ['--test', '--test-reporter=spec', '--test-reporter-destination=stdout',
  '--test-reporter=junit', `--test-reporter-destination=${path.join(reports, `${o.label}.xml`)}`, 'parity/parity.test.mjs'],
{ cwd: ROOT, stdio: 'inherit', env: { ...process.env, BASE_URL: o.url } })
process.exit(status ?? 1)
