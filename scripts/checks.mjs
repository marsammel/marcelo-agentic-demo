// Deterministic checks used by the gates. Each returns a list of problems; an empty list means PASS.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, activeRun, readJson, walk } from './lib.mjs'
import { protectedArea, readPolicy } from '../.claude/hooks/guard.mjs'

const git = (root, ...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

const forkPoint = (root) => git(root, 'merge-base', readJson(path.join(root, 'gates.json')).base, 'HEAD').trim()
function changedFiles(root) {
  return [
    ...git(root, 'diff', '--name-only', '--no-renames', '-z', forkPoint(root)).split('\0'),
    ...git(root, 'ls-files', '--others', '--exclude-standard', '-z').split('\0'),
  ].filter(Boolean)
}

/** Second layer behind the guard hook: catches protected files changed by any route. */
export function protectedFiles(root = ROOT, unlocked = process.env.GUARD_UNLOCK ?? '') {
  const fork = forkPoint(root), changed = changedFiles(root)
  // Policy comes from the base branch, so a branch cannot loosen the rules it is judged by.
  const show = (f) => JSON.parse(git(root, 'show', `${fork}:${f}`))
  const policy = { areas: show('.claude/protected.json'), phase: show('gates.json').phase }
  return [...new Set(changed)].flatMap((f) => {
    const p = protectedArea(f, { root, policy, unlocked })
    return p ? [`${f} changed but is protected (${p.name})`] : []
  })
}

const DISABLED = /@(Disabled|Ignore)\b|\b(it|test|describe)\.(skip|todo|only)\s*\(|\bskip:\s*(true|['"`])|\bassumeTrue\s*\(\s*false/
export function disabledTests(root = ROOT) {
  const isTest = (p) => /\/src\/test\/.*\.java$|\.test\.(m?js|tsx?)$/.test(p) && !p.includes('/tests/harness/')
  return walk(root, isTest).flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').flatMap((l, i) =>
    DISABLED.test(l) ? [`${path.relative(root, f)}:${i + 1} ${l.trim()}`] : []))
}

/** JUnit XML (Surefire, Failsafe, node --test) → Map of "Class.method" → passed | failed | skipped */
export function readReports(root = ROOT) {
  const results = new Map()
  for (const f of walk(root, (p) => /\/(surefire|failsafe|junit)-reports\/.*\.xml$/.test(p))) {
    const xml = fs.readFileSync(f, 'utf8')
    for (const m of xml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
      const attr = (n) => m[1].match(new RegExp(`(?:^|\\s)${n}="([^"]*)"`))?.[1] ?? ''
      const status = /<(failure|error)\b/.test(m[3] ?? '') ? 'failed' : /<skipped\b/.test(m[3] ?? '') ? 'skipped' : 'passed'
      const name = attr('name').replace(/\(.*$/, '')
      // Node reports every test under the class "test"; those names already look like Devices.create_…
      const key = attr('classname') === 'test' ? name : `${attr('classname').split('.').at(-1)}.${name}`
      // The same test can run against several apps or parameters. The worst result wins.
      const rank = { passed: 0, skipped: 1, failed: 2 }
      if (!results.has(key) || rank[status] > rank[results.get(key)]) results.set(key, status)
    }
  }
  return results
}

/** Every AC in the active run's change.md must name a test, and that test must have passed. */
export function evidence(root = ROOT, results = readReports(root)) {
  const run = activeRun(root)
  if (!run) return []
  const file = path.join(run.dir, 'change.md')
  if (!fs.existsSync(file)) return ['change.md is missing']
  const text = fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '')
  const acs = [...new Set([...text.matchAll(/^- \*\*(AC-\d+)\*\*/gm)].map((m) => m[1]))]
  if (!acs.length) return ['change.md has no acceptance criteria']
  const rows = [...text.matchAll(/^\|\s*(AC-\d+)\s*\|\s*([^|]*?)\s*\|/gm)]
  return acs.flatMap((ac) => {
    const tests = rows.filter((r) => r[1] === ac).flatMap((r) => r[2].split(',')).map((t) => t.replace(/`/g, '').trim()).filter(Boolean)
    if (!tests.length) return [`${ac} has no test`]
    return tests.flatMap((t) => results.get(t) === 'passed' ? [] : [`${ac} → ${t}: ${results.get(t) ?? 'did not run'}`])
  })
}

/** Work packages: no shared paths inside a wave, and every changed product file has an owner. */
export function workPackages(root = ROOT, changed = changedFiles(root)) {
  const run = activeRun(root)
  if (!run || (readJson(run.file, { pipeline: 'agent team' }).pipeline ?? 'single') !== 'agent team') return [] // older runs have no packages
  const text = fs.readFileSync(path.join(run.dir, 'change.md'), 'utf8').replace(/<!--[\s\S]*?-->/g, '')
  const packages = [...text.matchAll(/^\|\s*(T\d+)\s*\|\s*([\w-]+)\s*\|\s*(\d+)\s*\|([^|]*)\|/gm)]
    .map((m) => ({ id: m[1], agent: m[2], wave: +m[3], owns: [...m[4].matchAll(/`([^`]+)`/g)].map((p) => p[1]) }))
  if (!packages.length) return ['change.md has no work packages']
  const covers = (owned, file) => owned === file || (owned.endsWith('/') && file.startsWith(owned))
  const problems = packages.filter((p) => !p.owns.length).map((p) => `${p.id} owns no path`)
  packages.forEach((a, i) => packages.slice(i + 1).filter((b) => b.wave === a.wave).forEach((b) => {
    for (const x of a.owns) for (const y of b.owns) if (covers(x, y) || covers(y, x)) problems.push(`${a.id} and ${b.id} share ${x.length > y.length ? x : y} in wave ${a.wave}`)
  }))
  const product = changed.filter((f) => /^(modern|web|simulator|k8s)\/|^compose\.yml$/.test(f))
  for (const f of product) if (!packages.some((p) => p.owns.some((o) => covers(o, f)))) problems.push(`${f} changed but belongs to no package`)
  return problems
}
export { readPolicy }
