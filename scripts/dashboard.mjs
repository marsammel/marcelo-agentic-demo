#!/usr/bin/env node
// Builds docs/dashboard.html, one file that opens without a server or internet.
//   node scripts/dashboard.mjs
// Sources: runs/*/state.json, and the earlier .NET pipeline in docs/history. Nothing on the page is estimated.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, readJson } from './lib.mjs'

const GENERATIONS = { 'dotnet': '1. Five agents, .NET', 'single': '2. One session and a reviewer, Java', 'agent team': '3. Agent team, Java' }

function fromDotnet() {
  return readJson(path.join(ROOT, 'docs/history/dotnet-pipeline.json'), { runs: [] }).runs.map((r) => {
    const known = r.sessions.length > 0
    return {
      id: r.id, title: r.title, generation: GENERATIONS.dotnet, outcome: r.outcome, start: r.startedAt, end: r.closedAt, waits: r.waits,
      complete: known, cost: known ? r.orchestratorCost + r.sessions.reduce((n, s) => n + s.cost, 0) : null, coordination: r.orchestratorCost,
      note: known ? 'This version recorded what the orchestrator cost, but not when it was working.' : 'Agent sessions were not recorded for this run, so its cost and times are left out.',
      findings: null, // the saved totals of this version hid findings that were fixed later
      sessions: r.sessions.map((s) => ({ ...s, tools: null })),
    }
  })
}
function fromRuns() {
  const dir = path.join(ROOT, 'runs')
  return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('_'))
    .map((d) => readJson(path.join(dir, d.name, 'state.json'))).filter((s) => s.closedAt).map((s) => {
      const rows = s.usage?.dispatches ?? [], complete = Boolean(s.usage?.complete)
      const cost = (who) => complete ? s.usage.parts.filter((p) => p.who === who).flatMap((p) => Object.values(p.byModel)).reduce((n, m) => n + m.cost, 0) : null
      return {
        id: s.id, title: s.title, generation: GENERATIONS[s.pipeline ?? 'single'], outcome: s.outcome, start: s.startedAt, end: s.closedAt,
        complete, cost: complete ? s.usage.cost : null, coordination: cost('main session'),
        note: !complete ? `Incomplete: ${s.usage?.problems.join('; ') ?? 'not measured'}.` : rows.length ? '' : 'Times by session are missing. Run "node scripts/run.mjs remeasure" on the computer where this run happened.',
        findings: s.reviews.reduce((n, r) => n + r.blocker + r.major, 0), reviews: s.reviews.length,
        waits: s.human.filter((h) => h.askedAt).map((h) => ({ start: h.askedAt, end: h.at, what: h.checkpoint })),
        sessions: rows.map((d) => ({ agent: d.agent, task: d.task, model: d.model, start: d.startedAt, end: d.endedAt, turns: d.turns, tools: d.tools, cost: d.cost })),
      }
    })
}
const runs = [...fromDotnet(), ...fromRuns()].sort((a, b) => a.start.localeCompare(b.start))
const data = JSON.stringify({ runs, generations: Object.values(GENERATIONS), prices: readJson(path.join(ROOT, 'scripts/prices.json')).checked }).replace(/</g, '\\u003c')
const page = fs.readFileSync(path.join(ROOT, 'scripts/dashboard.template.html'), 'utf8').replace('/*DATA*/null', () => data)
fs.writeFileSync(path.join(ROOT, 'docs/dashboard.html'), page)
console.log(`docs/dashboard.html: ${runs.length} runs, ${runs.reduce((n, r) => n + r.sessions.length, 0)} agent sessions`)
