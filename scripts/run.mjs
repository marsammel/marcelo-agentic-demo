#!/usr/bin/env node
// Run bookkeeping. Scripts own state.json, so the record does not depend on a model remembering to write it.
//   node scripts/run.mjs start M1-parity-suite "Parity suite"
//   node scripts/run.mjs review --blocker 0 --major 1 --minor 3    (after each review; counts are what THAT review found)
//   node scripts/run.mjs human plan approved "note"                (only after the human has answered)
//   node scripts/run.mjs close done|discarded|blocked
//   node scripts/run.mjs status
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, activeRun, readJson, writeJson } from './lib.mjs'
import { measureRun } from './usage.mjs'

const MAX_REVIEWS = 3
const [cmd, ...args] = process.argv.slice(2)
const die = (m) => { console.error(m); process.exit(1) }
const now = () => new Date().toISOString()
const active = activeRun()

if (cmd === 'start') {
  const [id, title] = args
  if (!/^[A-Z]\d+[a-z]?-[a-z0-9-]+$/.test(id ?? '') || !title) die('usage: run.mjs start M1-short-name "Title"')
  if (active) die(`${active.id} is still active. Close it first.`)
  const dir = path.join(ROOT, 'runs', id)
  if (fs.existsSync(dir)) die(`runs/${id} already exists`)
  fs.mkdirSync(dir)
  fs.copyFileSync(path.join(ROOT, 'runs/_templates/change.md'), path.join(dir, 'change.md'))
  writeJson(path.join(dir, 'state.json'), { id, title, outcome: 'running', startedAt: now(), closedAt: null, gates: [], reviews: [], human: [], usage: null })
  fs.writeFileSync(path.join(ROOT, 'runs/.active'), id)
  console.log(`started ${id}`)
} else if (!active) die('No active run.')
else {
  const state = readJson(active.file)
  if (cmd === 'review') {
    const n = (k) => { const v = args[args.indexOf(`--${k}`) + 1]; if (!args.includes(`--${k}`) || !/^\d+$/.test(v)) die(`--${k} <count> is required`); return +v }
    if (state.reviews.length >= MAX_REVIEWS) die(`STOP: ${MAX_REVIEWS} reviews already recorded. Close the run as blocked and ask the human.`)
    state.reviews.push({ at: now(), blocker: n('blocker'), major: n('major'), minor: n('minor') })
    writeJson(active.file, state)
    console.log(`review ${state.reviews.length} of ${MAX_REVIEWS} recorded`)
  } else if (cmd === 'human') {
    const [checkpoint, decision, note = ''] = args
    if (!['plan', 'merge'].includes(checkpoint) || !['approved', 'changes', 'stop'].includes(decision)) die('usage: run.mjs human plan|merge approved|changes|stop "note"')
    state.human.push({ at: now(), checkpoint, decision, note })
    writeJson(active.file, state)
  } else if (cmd === 'close') {
    const [outcome] = args
    if (!['done', 'discarded', 'blocked'].includes(outcome)) die('usage: run.mjs close done|discarded|blocked')
    if (outcome === 'done') {
      const review = state.reviews.at(-1), gate = state.gates.at(-1)
      if (gate?.result !== 'PASS') die('Cannot close as done: the last gate run is not PASS.')
      if (!review) die('Cannot close as done: no independent review.')
      if (review.blocker || review.major) die('Cannot close as done: the last review has open blocker or major findings.')
      if (gate.at < review.at) die('Cannot close as done: run the gates again after the last review.')
      if (state.human.filter((h) => h.checkpoint === 'merge').at(-1)?.decision !== 'approved') die('Cannot close as done: the human has not approved the merge.')
    }
    state.closedAt = now()
    state.outcome = outcome
    state.usage = measureRun(readJson(path.join(ROOT, 'runs/.sessions.json'), {}), state.startedAt, state.closedAt)
    writeJson(active.file, state)
    fs.unlinkSync(path.join(ROOT, 'runs/.active'))
    console.log(`closed ${state.id}: ${outcome}, cost ${state.usage.cost === null ? 'unknown (' + state.usage.problems.join('; ') + ')' : '$' + state.usage.cost.toFixed(2)}`)
  } else if (cmd === 'status') console.log(JSON.stringify(state, null, 2))
  else die('commands: start, review, human, close, status')
}
