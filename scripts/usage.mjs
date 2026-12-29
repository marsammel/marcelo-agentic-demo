// Reads Claude Code transcripts: tokens, cost and time for the main session and each subagent, inside the run's time windows.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, readJson, walk } from './lib.mjs'

const PRICES = readJson(path.join(ROOT, 'scripts/prices.json')).models
const KINDS = ['input', 'write5m', 'write1h', 'read', 'output']
const family = (model, context) => {
  const f = ['fable', 'opus', 'sonnet', 'haiku'].find((n) => model?.includes(n)) ?? 'unknown'
  return f === 'haiku' && context > 100_000 ? 'haiku-long' : f
}
const inside = (windows, at) => windows.some((w) => at >= w.from && at <= w.to)
const textOf = (content) => typeof content === 'string' ? content : (content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('\n')

function readEvents(file, windows, skipSidechain) {
  return fs.readFileSync(file, 'utf8').split('\n').flatMap((line) => { try { return [JSON.parse(line)] } catch { return [] } })
    .filter((o) => o.timestamp && inside(windows, o.timestamp) && !(skipSidechain && o.isSidechain))
}
/** Totals per model. A model without a price costs null, never zero. */
function total(events) {
  const messages = new Map() // streaming repeats an id; the last one is final
  for (const o of events) if (o.type === 'assistant' && o.message?.usage && o.message.model !== '<synthetic>') messages.set(o.message.id ?? o.uuid, o.message)
  const byModel = {}
  for (const m of messages.values()) {
    const u = m.usage, written = u.cache_creation_input_tokens ?? 0, write1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0
    const t = { turns: 1, input: u.input_tokens ?? 0, write5m: written - write1h, write1h, read: u.cache_read_input_tokens ?? 0, output: u.output_tokens ?? 0 }
    const f = family(m.model, t.input + written + t.read), p = PRICES[f]
    byModel[f] ??= { turns: 0, input: 0, write5m: 0, write1h: 0, read: 0, output: 0, cost: 0 }
    for (const k of Object.keys(t)) byModel[f][k] += t[k]
    byModel[f].cost = p && byModel[f].cost !== null ? byModel[f].cost + KINDS.reduce((s, k) => s + t[k] * p[k], 0) / 1e6 : null
  }
  return byModel
}
export const measureFile = (file, windows, skipSidechain = false) => total(readEvents(file, windows, skipSidechain))

const HEADER = /\[run:[^\]]+\]\s*\[agent:([^\]]+)\](?:\s*\[task:([^\]]+)\])?/
/** One row per piece of work: a subagent's task (or its continuation), or a turn of the main session. */
function dispatches(events, isMain, meta) {
  const parts = []
  for (const o of events) {
    const text = o.type === 'user' && !o.isMeta ? textOf(o.message?.content) : ''
    const header = isMain ? null : text.match(HEADER)
    if (!parts.length || header || (isMain && text)) parts.push({ header, events: [] })
    parts.at(-1).events.push(o)
  }
  return parts.flatMap(({ header, events: e }) => {
    const byModel = total(e), models = Object.entries(byModel)
    if (!models.length) return []
    const tools = new Set(e.flatMap((o) => o.type === 'assistant' && Array.isArray(o.message?.content) ? o.message.content.filter((c) => c.type === 'tool_use').map((c) => c.id) : []))
    const sum = (k) => models.reduce((n, [, m]) => n + m[k], 0), costs = models.map(([, m]) => m.cost)
    const from = e[0].timestamp, to = e.at(-1).timestamp
    return [{
      agent: isMain ? 'orchestrator' : header?.[1].trim() ?? meta.agentType ?? 'helper',
      task: isMain ? null : header?.[2]?.trim() ?? meta.description ?? null,
      model: models.sort((a, b) => b[1].turns - a[1].turns)[0][0].replace('-long', ''),
      startedAt: from, endedAt: to, seconds: Math.round((Date.parse(to) - Date.parse(from)) / 1000),
      turns: sum('turns'), tools: tools.size, tokensIn: sum('input') + sum('write5m') + sum('write1h') + sum('read'), tokensOut: sum('output'),
      cost: costs.includes(null) ? null : +costs.reduce((a, b) => a + b, 0).toFixed(4),
    }]
  })
}

function metaOf(file) {
  try { return JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, '.meta.json'), 'utf8')) } catch { return {} } // only subagents have one
}

/** `complete` is false when something could not be read; then the cost is unknown instead of too low. */
export function measureRun(sessions, windows) {
  const parts = [], rows = [], problems = [], counted = new Set()
  const read = (file, who, session) => {
    let events = readEvents(file, windows, who === 'main session')
    // Claude Code's helper sessions start with a copy of another transcript. Each message counts once, for the session that wrote it.
    const ids = events.filter((o) => o.type === 'assistant' && o.message?.id).map((o) => o.message.id)
    if (ids.some((id) => counted.has(id))) events = events.slice(events.findIndex((o) => o.type === 'assistant' && o.message?.id && !counted.has(o.message.id)) >>> 0).filter((o) => !counted.has(o.message?.id))
    ids.forEach((id) => counted.add(id))
    const byModel = total(events), meta = metaOf(file)
    if (!Object.keys(byModel).length) return
    parts.push({ who, session, byModel })
    rows.push(...dispatches(events, who === 'main session', meta))
  }
  for (const [id, transcript] of Object.entries(sessions)) {
    if (!fs.existsSync(transcript)) { problems.push(`transcript missing for session ${id}`); continue }
    read(transcript, 'main session', id)
    // Named agents first, so a helper's copy never takes the credit for their work.
    const files = walk(path.join(transcript.replace(/\.jsonl$/, ''), 'subagents'), (p) => p.endsWith('.jsonl'))
    for (const f of files.sort((a, b) => !metaOf(a).agentType - !metaOf(b).agentType)) read(f, 'subagent', id)
  }
  if (!parts.some((p) => p.who === 'main session')) problems.push('no main-session usage found')
  const costs = parts.flatMap((p) => Object.values(p.byModel).map((m) => m.cost))
  if (costs.includes(null)) problems.push('a model has no price in prices.json')
  return {
    complete: problems.length === 0, problems, cost: problems.length ? null : +costs.reduce((a, b) => a + b, 0).toFixed(4),
    parts, dispatches: rows.sort((a, b) => a.startedAt.localeCompare(b.startedAt)),
  }
}
