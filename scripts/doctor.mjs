#!/usr/bin/env node
// Is this computer ready for the demo?   node scripts/doctor.mjs
// Read-only: it checks and explains, and never installs or changes anything.
import { spawnSync } from 'node:child_process'
import net from 'node:net'
import os from 'node:os'

const sh = (cmd, ...args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 15_000, shell: process.platform === 'win32' }); return r.status === 0 ? r.stdout.trim() : null }
const rows = []
/** level: must (blocks the demo), later (needed by a later phase) */
const check = (level, name, good, detail, fix) => rows.push({ mark: good ? 'OK  ' : level === 'must' ? 'FIX ' : 'TODO', name, detail, fix: good ? '' : fix })
const GB = 1024 ** 3

const mac = process.platform === 'darwin'
check('later', 'demo computer', mac, `${mac ? 'macOS ' + sh('sw_vers', '-productVersion') : os.type()}, ${os.cpus()[0]?.model.trim()}, ${Math.round(os.totalmem() / GB)} GB`, 'This is not the Mac. Run it there too.')
check('must', 'Node 22 or newer', +process.versions.node.split('.')[0] >= 22, process.version, 'brew install node@22')
check('must', 'Git', sh('git', '--version'), sh('git', '--version') ?? 'missing', 'xcode-select --install')
check('later', 'Claude Code', sh('claude', '--version'), sh('claude', '--version') ?? 'missing', 'Only needed to run the agent live. The apps, tests and recorded runs work without it')

const info = sh('docker', 'info', '--format', '"{{json .}}"')?.replace(/^"|"$/g, '')
let engine; try { engine = JSON.parse(info) } catch { /* no engine */ }
const up = Boolean(engine?.ServerVersion)
check('must', 'container engine', up, up ? `${engine.OperatingSystem}, ${engine.Architecture}` : 'not answering', 'Start Rancher Desktop and choose the dockerd (moby) engine')
if (up) {
  check('must', 'engine memory', engine.MemTotal >= 5.5 * GB, `${(engine.MemTotal / GB).toFixed(1)} GB`, 'Rancher Desktop > Preferences > Virtual Machine: 8 GB')
  check('must', 'docker compose', sh('docker', 'compose', 'version'), sh('docker', 'compose', 'version', '--short') ?? 'missing', 'Comes with Rancher Desktop; reopen the terminal')
  const image = sh('docker', 'image', 'ls', '--format', '{{.Repository}}:{{.Tag}}')?.split('\n').find((i) => i.includes('middleware/weblogic:14.1.1'))
  const arch = image && sh('docker', 'image', 'inspect', image, '--format', '{{.Architecture}}')
  check('later', 'WebLogic 14.1.1 image', image, image ? `${image} (${arch})` : 'not pulled', 'See docs/mac-setup.md, step 3')
  if (image) check('later', 'WebLogic runs natively', arch === engine.Architecture.replace('aarch64', 'arm64').replace('x86_64', 'amd64'), arch, 'Wrong architecture: it would run emulated and slowly. Pull it again with --platform')
}
check('later', 'Kubernetes', sh('kubectl', 'get', 'nodes', '--request-timeout=5s'), sh('kubectl', 'config', 'current-context') ?? 'no cluster', 'Turn on Kubernetes in Rancher Desktop (phase 5 only)')

for (const [port, use] of [[7001, 'legacy app'], [8080, 'modern app'], [5173, 'web map']]) {
  const busy = await new Promise((r) => { const s = net.connect({ port, host: '127.0.0.1' }); s.setTimeout(1000, () => { s.destroy(); r(false) }); s.on('connect', () => { s.destroy(); r(true) }); s.on('error', () => r(false)) })
  check('later', `port ${port} (${use})`, !busy, busy ? 'in use' : 'free', 'Fine if it is this demo; otherwise stop what is using it')
}

for (const r of rows) console.log(`${r.mark} ${r.name.padEnd(24)} ${r.detail}${r.fix ? `\n     -> ${r.fix}` : ''}`)
const fix = rows.filter((r) => r.mark === 'FIX ').length
console.log(fix ? `\n${fix} thing(s) to fix.` : '\nReady for the current phase.')
process.exit(fix ? 1 : 0)
