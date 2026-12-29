// Reads Claude Code transcripts and totals tokens and cost inside a time window.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, readJson, walk } from './lib.mjs'

const PRICES = readJson(path.join(ROOT, 'scripts/prices.json')).models
const family = (model, context) => {
  const f = ['fable', 'opus', 'sonnet', 'haiku'].find((n) => model?.includes(n)) ?? 'unknown'
  return f === 'haiku' && context > 100_000 ? 'haiku-long' : f
}

export function measureFile(file, from, to, skipSidechain = false) {
  const messages = new Map()
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    let o; try { o = JSON.parse(line) } catch { continue }
    if (o.type !== 'assistant' || !o.message?.usage || (skipSidechain && o.isSidechain)) continue
    if (!(o.timestamp >= from && o.timestamp <= to)) continue
    messages.set(o.message.id ?? o.uuid, o.message) // streaming repeats an id; the last one is final
  }
  const byModel = {}
  for (const m of messages.values()) {
    if (m.model === '<synthetic>') continue
    const u = m.usage, written = u.cache_creation_input_tokens ?? 0
    const write1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0
    const t = { turns: 1, input: u.input_tokens ?? 0, write5m: written - write1h, write1h, read: u.cache_read_input_tokens ?? 0, output: u.output_tokens ?? 0 }
    const f = family(m.model, t.input + written + t.read)
    byModel[f] ??= { turns: 0, input: 0, write5m: 0, write1h: 0, read: 0, output: 0, cost: 0 }
    for (const k of Object.keys(t)) byModel[f][k] += t[k]
    const p = PRICES[f]
    byModel[f].cost = p && byModel[f].cost !== null
      ? byModel[f].cost + ['input', 'write5m', 'write1h', 'read', 'output'].reduce((s, k) => s + t[k] * p[k], 0) / 1e6
      : null // unknown price is reported as unknown, never as zero
  }
  return byModel
}

/** Usage for the main session(s) and their subagents. `complete` is false when a part could not be read. */
export function measureRun(sessions, from, to) {
  const parts = [], problems = []
  for (const [id, transcript] of Object.entries(sessions)) {
    if (!fs.existsSync(transcript)) { problems.push(`transcript missing for session ${id}`); continue }
    const main = measureFile(transcript, from, to, true)
    if (Object.keys(main).length) parts.push({ who: 'main session', session: id, byModel: main })
    const dir = path.join(transcript.replace(/\.jsonl$/, ''), 'subagents')
    for (const f of walk(dir, (p) => p.endsWith('.jsonl'))) {
      const sub = measureFile(f, from, to)
      if (Object.keys(sub).length) parts.push({ who: 'subagent', session: id, byModel: sub })
    }
  }
  if (!parts.some((p) => p.who === 'main session')) problems.push('no main-session usage found')
  const costs = parts.flatMap((p) => Object.values(p.byModel).map((m) => m.cost))
  if (costs.includes(null)) problems.push('a model has no price in prices.json')
  return { complete: problems.length === 0, problems, cost: problems.length ? null : +costs.reduce((a, b) => a + b, 0).toFixed(4), parts }
}
