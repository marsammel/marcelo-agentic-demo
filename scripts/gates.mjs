#!/usr/bin/env node
// The quality gate. Exit 0 = green. Used the same way by Claude, the human and CI.
// A gate that is due in the current phase but not configured FAILS. Nothing is skipped quietly.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, activeRun, readJson, walk, writeJson } from './lib.mjs'
import * as checks from './checks.mjs'

const CHECKS = { protected: checks.protectedFiles, 'disabled-tests': checks.disabledTests, evidence: checks.evidence, packages: checks.workPackages }
const config = readJson(path.join(ROOT, 'gates.json'))

// Delete old reports so stale results can never count as evidence.
for (const f of walk(ROOT, (p) => /\/(surefire|failsafe|junit)-reports\/.*\.xml$/.test(p))) fs.unlinkSync(f)

const due = config.gates.filter((g) => g.from <= config.phase && config.phase <= (g.until ?? Infinity))
const results = new Map()
// Commands first: the evidence check reads the reports they produce.
for (const g of [...due.filter((g) => !g.check), ...due.filter((g) => g.check)]) {
  const t0 = Date.now()
  let problems = []
  console.log(`\n=== ${g.name}`)
  try {
    if (g.check) problems = CHECKS[g.check]()
    else if (!g.run) problems = [`due since phase ${g.from} but has no command in gates.json`]
    else if (spawnSync(g.run, { cwd: ROOT, shell: true, stdio: 'inherit' }).status !== 0) problems = [`failed: ${g.run}`]
  } catch (e) { problems = [`could not run: ${e.message}`] }
  problems.forEach((p) => console.log(`  - ${p}`))
  results.set(g.name, { name: g.name, result: problems.length ? 'FAIL' : 'PASS', seconds: +((Date.now() - t0) / 1000).toFixed(1) })
}

const list = due.map((g) => results.get(g.name))
const failed = list.filter((r) => r.result === 'FAIL')
console.log(`\n=== SUMMARY (phase ${config.phase}: ${config.phases[config.phase]})`)
list.forEach((r) => console.log(`${r.result}  ${r.name}  ${r.seconds}s`))
config.gates.filter((g) => g.from > config.phase).forEach((g) => console.log(`----  ${g.name}  (from phase ${g.from})`))
console.log(failed.length ? 'GATES: FAIL' : 'GATES: PASS')

const run = activeRun()
if (run) {
  const state = readJson(run.file)
  state.gates.push({ at: new Date().toISOString(), result: failed.length ? 'FAIL' : 'PASS', failed: failed.map((f) => f.name) })
  writeJson(run.file, state)
}
process.exit(failed.length ? 1 : 0)
