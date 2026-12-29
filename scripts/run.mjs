#!/usr/bin/env node
// Run bookkeeping. Scripts own state.json, so the record does not depend on a model remembering to write it.
//   node scripts/run.mjs start M1-parity-suite "Parity suite"
//   node scripts/run.mjs review --blocker 0 --major 1 --minor 3    (after each review; counts are what THAT review found)
//   node scripts/run.mjs human plan approved "note"                (only after the human has answered)
//   node scripts/run.mjs human merge approved "note" --accept-open  (they accept it with findings still open)
//   node scripts/run.mjs close done|discarded|blocked
//   node scripts/run.mjs status | usage
//   node scripts/run.mjs ask plan|merge                            (just before asking the human; measures the wait)
//   node scripts/run.mjs reopen <run id>                           (continue a run that was closed as blocked)
//   node scripts/run.mjs remeasure                                 (read the transcripts of closed runs again, while they exist)
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, activeRun, readJson, writeJson } from './lib.mjs'
import { measureRun } from './usage.mjs'

const MAX_REVIEWS = 3
const [cmd, ...args] = process.argv.slice(2)
const die = (m) => { console.error(m); process.exit(1) }
const now = () => new Date().toISOString()
const active = activeRun()
function measure(state, end) {
  const past = state.windows ?? []
  return measureRun(readJson(path.join(ROOT, 'runs/.sessions.json'), {}), [...past, { from: past.at(-1)?.next ?? state.startedAt, to: end }])
}

if (cmd === 'start') {
  const [id, title] = args
  if (!/^[A-Z]\d+[a-z]?-[a-z0-9-]+$/.test(id ?? '') || !title) die('usage: run.mjs start M1-short-name "Title"')
  if (active) die(`${active.id} is still active. Close it first.`)
  const dir = path.join(ROOT, 'runs', id)
  if (fs.existsSync(dir)) die(`runs/${id} already exists`)
  fs.mkdirSync(dir)
  fs.copyFileSync(path.join(ROOT, 'runs/_templates/change.md'), path.join(dir, 'change.md'))
  writeJson(path.join(dir, 'state.json'), { id, title, outcome: 'running', startedAt: now(), closedAt: null, pipeline: 'agent team', windows: [], gates: [], reviews: [], human: [], usage: null })
  fs.writeFileSync(path.join(ROOT, 'runs/.active'), id)
  console.log(`started ${id}`)
} else if (cmd === 'reopen') {
  if (active) die(`${active.id} is still active. Close it first.`)
  const file = path.join(ROOT, 'runs', args[0] ?? '', 'state.json')
  if (!args[0] || !fs.existsSync(file)) die('usage: run.mjs reopen <run id>')
  const state = readJson(file)
  if (state.outcome !== 'blocked') die(`Only a blocked run can be reopened; this one is ${state.outcome}.`)
  // Time spent on other things between the two parts is not counted.
  writeJson(file, { ...state, windows: [...(state.windows ?? []), { from: state.windows?.at(-1)?.next ?? state.startedAt, to: state.closedAt, next: now() }], outcome: 'running', closedAt: null })
  fs.writeFileSync(path.join(ROOT, 'runs/.active'), args[0])
  console.log(`reopened ${args[0]}`)
} else if (cmd === 'remeasure') {
  for (const d of fs.readdirSync(path.join(ROOT, 'runs'), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('_'))) {
    const file = path.join(ROOT, 'runs', d.name, 'state.json'), state = readJson(file)
    if (!state.closedAt) continue
    const usage = measure(state, state.closedAt)
    if (!usage.complete) { console.log(`${d.name}: kept as it was (${usage.problems.join('; ')})`); continue }
    writeJson(file, { ...state, usage })
    console.log(`${d.name}: ${usage.dispatches.length} sessions, $${usage.cost.toFixed(2)}`)
  }
} else if (!active) die('No active run.')
else {
  const state = readJson(active.file)
  if (cmd === 'review') {
    const n = (k) => { const v = args[args.indexOf(`--${k}`) + 1]; if (!args.includes(`--${k}`) || !/^\d+$/.test(v)) die(`--${k} <count> is required`); return +v }
    if (state.reviews.length >= MAX_REVIEWS) die(`STOP: ${MAX_REVIEWS} reviews already recorded. Go to the merge checkpoint and show what is still open.`)
    state.reviews.push({ at: now(), blocker: n('blocker'), major: n('major'), minor: n('minor') })
    writeJson(active.file, state)
    console.log(`review ${state.reviews.length} of ${MAX_REVIEWS} recorded`)
  } else if (cmd === 'ask') {
    if (!['plan', 'merge'].includes(args[0])) die('usage: run.mjs ask plan|merge')
    state.asked = { checkpoint: args[0], at: now() }
    writeJson(active.file, state)
  } else if (cmd === 'human') {
    const acceptOpen = args.includes('--accept-open')
    const [checkpoint, decision, note = ''] = args.filter((a) => a !== '--accept-open')
    if (!['plan', 'merge'].includes(checkpoint) || !['approved', 'changes', 'stop'].includes(decision)) die('usage: run.mjs human plan|merge approved|changes|stop "note"')
    if (acceptOpen && !(checkpoint === 'merge' && decision === 'approved' && note)) die('--accept-open needs: human merge approved "their words"')
    const askedAt = state.asked?.checkpoint === checkpoint ? state.asked.at : null
    delete state.asked
    state.human.push({ askedAt, at: now(), checkpoint, decision, note, ...(acceptOpen ? { acceptOpen } : {}) })
    writeJson(active.file, state)
  } else if (cmd === 'close') {
    const [outcome] = args
    if (!['done', 'discarded', 'blocked'].includes(outcome)) die('usage: run.mjs close done|discarded|blocked')
    if (outcome === 'done') {
      const review = state.reviews.at(-1), gate = state.gates.at(-1)
      if (gate?.result !== 'PASS') die('Cannot close as done: the last gate run is not PASS.')
      if (!review) die('Cannot close as done: no independent review.')
      if (gate.at < review.at) die('Cannot close as done: run the gates again after the last review.')
      const merge = state.human.filter((h) => h.checkpoint === 'merge').at(-1)
      if ((review.blocker || review.major) && !merge?.acceptOpen) die('Cannot close as done: the last review has open blocker or major findings, and the human has not accepted them.')
      if (merge?.decision !== 'approved' || merge.at < review.at) die('Cannot close as done: the human has not approved the merge since the last review.')
    }
    state.closedAt = now()
    state.outcome = outcome
    state.usage = measure(state, state.closedAt)
    writeJson(active.file, state)
    fs.unlinkSync(path.join(ROOT, 'runs/.active'))
    console.log(`closed ${state.id}: ${outcome}, cost ${state.usage.cost === null ? 'unknown (' + state.usage.problems.join('; ') + ')' : '$' + state.usage.cost.toFixed(2)}`)
  } else if (cmd === 'usage') {
    const u = measure(state, now())
    if (!u.complete) console.log(`Incomplete: ${u.problems.join('; ')}`)
    for (const d of u.dispatches) console.log(`${d.agent.padEnd(13)} ${(d.task ?? '').padEnd(14)} ${d.model.padEnd(7)} ${(d.seconds / 60).toFixed(1).padStart(6)} min  ${d.cost === null ? 'unknown' : '$' + d.cost.toFixed(2)}`)
  } else if (cmd === 'status') console.log(JSON.stringify(state, null, 2))
  else die('commands: start, review, ask, human, close, reopen, remeasure, usage, status')
}
