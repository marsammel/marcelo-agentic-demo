#!/usr/bin/env node
// PreToolUse guard. Blocks what no run may do, whatever the prompt says.
// Exit 2 = blocked (stderr goes back to Claude). Any internal error also blocks: fail closed.
//
// This is a seatbelt, not a sandbox: a script that Claude writes and then runs is not inspected.
// The second layer is the "protected files" gate; the real wall is having no push or cloud credentials.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Taken from this file's location, not from the environment, so nothing can point the guard elsewhere.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const DEPLOY = {
  aws: null, az: null, gcloud: null, sam: null, cdk: null, // null = every subcommand
  terraform: ['apply', 'destroy', 'import'],
  pulumi: ['up', 'destroy'],
  helm: ['install', 'upgrade', 'uninstall'],
  kubectl: ['apply', 'create', 'delete', 'patch', 'replace', 'scale', 'rollout'],
  docker: ['push', 'login'],
  gh: ['pr', 'release', 'repo', 'api', 'secret', 'workflow'],
}
const SHELLS = new Set(['bash', 'sh', 'zsh', 'pwsh', 'powershell', 'cmd', 'eval', 'iex', 'invoke-expression'])
const WRITERS = new Set(['rm', 'mv', 'cp', 'tee', 'truncate', 'install', 'patch', 'dd', 'ln', 'unlink', 'rmdir',
  'set-content', 'add-content', 'out-file', 'remove-item', 'move-item', 'copy-item', 'new-item', 'clear-content', 'del', 'copy', 'move'])
const GIT_VALUE_OPTS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--super-prefix'])

/** Split a command line into simple commands (arrays of words). Quotes are removed, separators respected. */
export function parse(cmd) {
  const commands = [[]]
  let word = null, quote = null
  const endWord = () => { if (word !== null) { commands.at(-1).push(word); word = null } }
  const endCommand = () => { endWord(); if (commands.at(-1).length) commands.push([]) }
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i]
    if (quote) {
      if (c === quote) quote = null
      else if (quote === '"' && c === '$' && cmd[i + 1] === '(') { // $(...) runs even inside double quotes
        let depth = 0, j = i + 1
        for (; j < cmd.length; j++) { if (cmd[j] === '(') depth++; if (cmd[j] === ')' && --depth === 0) break }
        const inner = parse(cmd.slice(i + 2, j)); commands.splice(-1, 0, ...inner); i = j
      } else word += c
    } else if (c === '"' || c === "'") { quote = c; word ??= '' }
    else if (c === '\\' && /[\s"'\\$;&|]/.test(cmd[i + 1] ?? '')) { if (cmd[++i] !== '\n') word = (word ?? '') + cmd[i] }
    else if (/[;&|()\n`]/.test(c) && !(c === '&' && cmd[i - 1] === '>')) endCommand()
    else if (c === '>') { endWord(); if (commands.at(-1).at(-1) !== '>') commands.at(-1).push('>') }
    else if (/\s/.test(c)) endWord()
    else word = (word ?? '') + c
  }
  endCommand()
  return commands.filter((c) => c.length)
}

const base = (w) => w.replace(/\\/g, '/').split('/').at(-1).toLowerCase().replace(/\.(exe|cmd|bat)$/, '')

export function readPolicy(root = ROOT) {
  const areas = JSON.parse(fs.readFileSync(path.join(root, '.claude/protected.json'), 'utf8'))
  const { phase } = JSON.parse(fs.readFileSync(path.join(root, 'gates.json'), 'utf8'))
  const roles = JSON.parse(fs.readFileSync(path.join(root, '.claude/roles.json'), 'utf8'))
  return { areas, phase, roles, runActive: fs.existsSync(path.join(root, 'runs/.active')) }
}

/** Path inside the repo, in lower case because Windows ignores case. Starts with ../ when it is outside. */
function relative(file, { root, cwd }) {
  // A Git Bash path on Windows looks like /c/Users/...
  const native = (p) => process.platform === 'win32' ? p.replace(/^\/([a-zA-Z])\//, '$1:/') : p.replace(/\\/g, '/')
  return path.relative(root, path.resolve(native(cwd), native(file))).replace(/\\/g, '/').toLowerCase()
}
const outside = (rel) => rel === '..' || rel.startsWith('../') || path.isAbsolute(rel) || /^[a-z]:/.test(rel)

/** Returns the protected area a path falls in, or null. */
export function protectedArea(file, { root = ROOT, cwd = root, policy, unlocked = '' }) {
  const rel = relative(file, { root, cwd })
  if (outside(rel)) return null
  const open = unlocked.split(',').map((s) => s.trim())
  for (const [name, area] of Object.entries(policy.areas)) {
    if (policy.phase < area.fromPhase || open.includes(name)) continue
    if (area.paths.some((p) => {
      const q = p.toLowerCase()
      return q.endsWith('/') ? rel === q.slice(0, -1) || rel.startsWith(q) || (rel !== '' && q.startsWith(rel + '/')) : rel === q
    })) return { name, why: area.why }
  }
  return null
}

/** Returns why this agent may not write this path, or null. The main session has a role only while a run is active. */
function roleProblem(file, { root, cwd, policy, agent }) {
  const name = agent && policy.roles?.[agent] ? agent : policy.runActive ? 'orchestrator' : null
  const role = name && policy.roles?.[name]
  if (!role) return null
  const rel = relative(file, { root, cwd })
  if (outside(rel)) return null
  const hit = (list) => (list ?? []).some((p) => new RegExp(p).test(rel) || new RegExp(p).test(rel + '/'))
  return hit(role.write) && !hit(role.deny) ? null : `The ${name} may not write ${rel || 'the repo folder'}. ${role.why}`
}

function checkCommand(words, ctx, depth = 0) {
  if (depth > 5) return 'Command is nested too deeply to check.'
  let w = [...words]
  while (w.length && (/^\w+=/.test(w[0]) || ['sudo', 'env', 'command', 'exec', 'time', 'nohup', 'xargs', 'start-process', 'then', 'do', 'else', '!', '{', '}', '&'].includes(base(w[0])))) w.shift()
  if (!w.length) return null
  const tool = base(w[0]), args = w.slice(1)

  if (SHELLS.has(tool)) {
    const inline = args.filter((a) => /\s/.test(a) || tool === 'eval').join(' ')
    if (/^-e(nc|ncodedcommand)?$/i.test(args.find((a) => /^-e/i.test(a)) ?? '') && /^(pwsh|powershell)$/.test(tool)) return 'Encoded PowerShell commands cannot be reviewed.'
    for (const c of inline ? parse(inline) : []) { const r = checkCommand(c, ctx, depth + 1); if (r) return r }
  }

  if (tool === 'git') {
    let i = 0
    while (i < args.length && args[i].startsWith('-')) {
      if (args[i] === '-c' && /^alias\./i.test(args[i + 1] ?? '')) return 'Inline git aliases are blocked because they can hide a push.'
      i += GIT_VALUE_OPTS.has(args[i]) ? 2 : 1
    }
    const sub = args[i], rest = args.slice(i + 1)
    if (sub === 'push' || sub === 'send-pack') return 'git push is never allowed in a run. The human pushes.'
    if (sub === 'config' && rest.some((a) => /^(alias\.|core\.hookspath)/i.test(a))) return 'Changing git aliases or hooks is blocked.'
    if (rest.includes('--no-verify')) return '--no-verify skips checks.'
    if (['checkout', 'restore', 'rm', 'mv'].includes(sub)) {
      for (const a of rest) { const p = !a.startsWith('-') && protectedArea(a, ctx); if (p && a !== '.') return `${a} is protected (${p.name}). ${p.why}` }
    }
  }

  if (tool in DEPLOY) {
    const subs = DEPLOY[tool], sub = args.find((a) => !a.startsWith('-'))
    if (subs === null || subs.includes(sub)) return `"${tool}${sub ? ' ' + sub : ''}" reaches outside this machine. Runs never deploy or touch remote accounts.`
  }
  if (/^mvnw?$/.test(tool) && args.some((a) => /(^|:)deploy$/.test(a))) return 'mvn deploy publishes artifacts. Runs never deploy.'

  if (args.some((a) => /(^|[\\/])\.env(\.|$)/.test(a)) && tool !== 'git') return '.env files are off limits.'

  const targets = []
  args.forEach((a, i) => { if (a === '>' && args[i + 1]) targets.push(args[i + 1]) })
  const inPlace = ['sed', 'perl'].includes(tool) && args.some((a) => /^-[a-z]*i/i.test(a) || a.startsWith('--in-place'))
  if (WRITERS.has(tool) || inPlace) targets.push(...args.filter((a) => a !== '>' && !a.startsWith('-')).map((a) => a.replace(/^of=/, '')))
  for (const t of targets) {
    const p = protectedArea(t, ctx)
    if (p) return `${t} is protected (${p.name}). ${p.why}`
    const r = roleProblem(t, ctx)
    if (r) return r
  }
  return null
}

/** Returns a reason to block, or null. */
export function decide(event, { root = ROOT, policy = readPolicy(root), unlocked = '' } = {}) {
  const ctx = { root, cwd: event.cwd || root, policy, unlocked, agent: event.agent_type }
  const input = event.tool_input
  if (!input || !event.tool_name) throw new Error('unexpected hook payload')
  if (/^(Bash|PowerShell)$/.test(event.tool_name)) {
    if (typeof input.command !== 'string') throw new Error('no command in payload')
    if (/GUARD_UNLOCK/i.test(input.command)) return 'Only the human can unlock protected files.'
    // Heredoc bodies are data, except when they are fed to a shell.
    const cmd = input.command.replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g, (all, _q, _t, rest, at) =>
      /\b(ba|z|pw)?sh\b[^\n]*$/.test(input.command.slice(0, at).split('\n').at(-1)) ? all : rest)
    for (const c of parse(cmd)) { const r = checkCommand(c, ctx); if (r) return r }
    return null
  }
  const file = input.file_path ?? input.notebook_path
  if (typeof file !== 'string') throw new Error('no file path in payload')
  if (/(^|[\\/])\.env(\.|$)/.test(file)) return '.env files are off limits.'
  const p = protectedArea(file, ctx)
  return p ? `${file} is protected (${p.name}). ${p.why} Propose the change to the human instead.` : roleProblem(file, ctx)
}

// Compare names, not full paths: C: and c: differ as text, and a mismatch would switch the guard off.
if (path.basename(process.argv[1] ?? '').toLowerCase() === 'guard.mjs') {
  try {
    const reason = decide(JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, '')), { unlocked: process.env.GUARD_UNLOCK ?? '' })
    if (reason) { console.error(`BLOCKED: ${reason}`); process.exit(2) }
  } catch (e) {
    console.error(`BLOCKED: the guard could not check this call (${e.message}).`)
    process.exit(2)
  }
}
