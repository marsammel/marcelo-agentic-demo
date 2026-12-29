#!/usr/bin/env node
// Remembers which transcripts belong to this repo, so scripts/run.mjs can measure a run when it closes.
// Observability only: it never blocks a session.
import fs from 'node:fs'
import path from 'node:path'
try {
  const e = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, ''))
  const file = path.join(process.env.CLAUDE_PROJECT_DIR || e.cwd, 'runs', '.sessions.json')
  let seen = {}
  try { seen = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { /* first session */ }
  if (e.session_id && e.transcript_path && seen[e.session_id] !== e.transcript_path) {
    seen[e.session_id] = e.transcript_path
    fs.writeFileSync(file, JSON.stringify(seen, null, 2))
  }
} catch { /* never block */ }
