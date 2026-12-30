#!/usr/bin/env node
// PreToolUse guard. Blocks what no run may do, whatever the prompt says.
// Exit 2 = blocked (stderr goes back to Claude). Any internal error also blocks: fail closed.
//
// This is a seatbelt, not a sandbox: a script that Claude writes and then runs is not inspected.
// The second layer is the "protected files" gate; the real wall is having no push or cloud credentials.
import fs from 'node:fs'
import os from 'node:os'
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
const WRITERS = new Set(['rm', 'mv', 'tee', 'truncate', 'install', 'patch', 'dd', 'ln', 'unlink', 'rmdir',
  'set-content', 'add-content', 'out-file', 'remove-item', 'move-item', 'new-item', 'clear-content', 'del', 'move'])
const COPIES = new Set(['cp', 'copy', 'copy-item']) // these only read their sources
const GIT_VALUE_OPTS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--super-prefix'])
const PREFIXES = ['sudo', 'env', 'command', 'exec', 'time', 'nohup', 'xargs', 'start-process', 'then', 'do', 'else', '!', '{', '}', '&']
const CDS = new Set(['cd', 'chdir', 'pushd', 'popd', 'set-location', 'sl', 'push-location', 'pop-location'])
const BLOCK_WORDS = new Set(['if', 'elif', 'else', 'while', 'until', 'for', 'foreach', 'case', 'switch', 'try', 'function', '{'])
const SINK = /^(\/dev\/(null|stdout|stderr)|nul|\$null)$/i

// Marks that parse() leaves in words. LITERAL_* stand for a quoted or escaped character that must not be expanded.
const REDIRECT = '\x02', LITERAL_DOLLAR = '\x01', LITERAL_TILDE = '\x03'
const plain = (w) => w.replaceAll(LITERAL_DOLLAR, '$').replaceAll(LITERAL_TILDE, '~')

/**
 * Split a command line into simple commands (arrays of words). Quotes are removed, separators respected.
 * Each command also knows the separator before it (sep), the subshells around it (scope) and whether a $( or ` cut it short (cut).
 */
export function parse(cmd, outer = []) {
  const commands = []
  const scope = [...outer]
  let word = null, quote = null, quoted = false, subshells = 0, tick = false
  const start = (sep) => commands.push(Object.assign([], { sep, scope: [...scope], cut: false }))
  const add = (c) => { word = (word ?? '') + c }
  const endWord = () => { if (word !== null) commands.at(-1).push(word); word = null; quoted = false }
  const endCommand = (sep) => {
    endWord()
    const last = commands.at(-1)
    if (last.length) return start(sep)
    if (sep !== '\n') last.sep = sep // "a &&\nb" keeps the &&
    last.scope = [...scope]
  }
  const open = () => scope.push(`${outer.length}.${++subshells}.${commands.length}`)
  start('')
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i], next = cmd[i + 1] ?? ''
    if (quote) {
      if (c === quote) quote = null
      else if (quote === '"' && c === '$' && next === '(') { // $(...) runs even inside double quotes
        let depth = 0, j = i + 1
        for (; j < cmd.length; j++) { if (cmd[j] === '(') depth++; if (cmd[j] === ')' && --depth === 0) break }
        commands.splice(-1, 0, ...parse(cmd.slice(i + 2, j), [...scope, `sub${i}`])); add('$('); i = j
      } else add(quote === "'" && c === '$' ? LITERAL_DOLLAR : c === '~' ? LITERAL_TILDE : c)
    } else if (c === '"' || c === "'") { quote = c; quoted = true; word ??= '' }
    else if (c === '\\' && /[\s"'\\$;&|]/.test(next)) { if (cmd[++i] !== '\n') add(next === '$' ? LITERAL_DOLLAR : next) }
    else if (c === '>' || (c === '&' && next === '>')) {
      if (word !== null && !quoted && /^\d+$/.test(word)) word = null // the 2 in 2>file is a stream, not an argument
      endWord()
      if (c === '&') i++
      if (cmd[i + 1] === '>' || cmd[i + 1] === '|') i++
      if (cmd[i + 1] === '&') {
        const copy = cmd.slice(i + 2).match(/^(\d+-?|-)(?=$|[\s;&|()<>`])/) // 2>&1 copies a stream; >&name writes a file
        i++
        if (copy) { i += copy[0].length; continue }
      }
      if (commands.at(-1).at(-1) !== REDIRECT) commands.at(-1).push(REDIRECT)
    } else if (/[;&|()\n`]/.test(c)) {
      endWord()
      if (c === '(' || (c === '`' && !tick)) commands.at(-1).cut = commands.at(-1).length > 0
      const two = (c === '&' || c === '|') && next === c
      if (c === '(') open()
      else if (c === ')') scope.pop()
      else if (c === '`') { if (tick) scope.pop(); else open(); tick = !tick }
      endCommand(two ? c + c : /[()`]/.test(c) ? ';' : c)
      if (two || (c === '|' && next === '&')) i++
    } else if (/\s/.test(c)) endWord()
    else add(c)
  }
  endWord()
  return commands.filter((c) => c.length)
}

const base = (w) => w.replace(/\\/g, '/').split('/').at(-1).toLowerCase().replace(/\.(exe|cmd|bat)$/, '')

export function readPolicy(root = ROOT) {
  const areas = JSON.parse(fs.readFileSync(path.join(root, '.claude/protected.json'), 'utf8'))
  const { phase } = JSON.parse(fs.readFileSync(path.join(root, 'gates.json'), 'utf8'))
  const roles = JSON.parse(fs.readFileSync(path.join(root, '.claude/roles.json'), 'utf8'))
  return { areas, phase, roles, runActive: fs.existsSync(path.join(root, 'runs/.active')) }
}

/** Git Bash writes C:\ as /c/ and the temp folder as /tmp. */
const native = (p) => process.platform === 'win32'
  ? p.replace(/^\/([a-zA-Z])(\/|$)/, '$1:/').replace(/^\/tmp(?=\/|$)/, () => os.tmpdir())
  : p.replace(/\\/g, '/')

/** Path inside the repo, in lower case because Windows ignores case. Starts with ../ when it is outside. */
function relative(file, { root, cwd }) {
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

/**
 * What the guard follows from one command to the next: the folders a relative path may belong to, and known variables.
 * A variable that maps to null is one whose value cannot be known.
 */
const newShell = (cwd) => ({ cwds: [cwd], seen: [cwd], fallback: null, vars: new Map() })
const clone = (s) => ({ cwds: [...s.cwds], seen: [...s.seen], fallback: s.fallback && [...s.fallback], vars: new Map(s.vars) })
const union = (...lists) => [...new Set(lists.flat())]
const varName = (name, ps) => ps ? name.toLowerCase() : name

function lookup(name, ctx, shell) {
  const key = varName(name, ctx.ps)
  if (shell.vars.has(key)) return shell.vars.get(key)
  const upper = name.toUpperCase()
  if (upper === 'PWD') return shell.cwds.length === 1 ? shell.cwds[0] : '.'
  if (upper === 'CLAUDE_PROJECT_DIR') return ctx.root
  if (upper === 'HOME') return os.homedir()
  return ['TMPDIR', 'TEMP', 'TMP'].includes(upper) ? process.env[upper] || os.tmpdir() : null
}

/** Puts in the values the guard knows. An unknown variable stays as written, so it is judged as a path in the repo. */
function expand(word, ctx, shell) {
  return word
    .replace(/(\\?)\$(?:env:(\w+)|\{(\w+)\}|([A-Za-z_]\w*))/gi, (all, escaped, env, braced, bare) =>
      (escaped && !ctx.ps) ? all : lookup(env ?? braced ?? bare, ctx, shell) ?? all)
    .replace(/^~(?=$|[\\/])/, () => os.homedir())
}

/** Remembers S=value. Returns the words still to check: in PowerShell, "$x = command" runs the command. */
function assign(words, ctx, shell, conditional) {
  const set = (name, raw) => {
    const key = varName(name, ctx.ps), value = plain(expand(raw, ctx, shell))
    const unknown = words.cut || !value || /[$`]/.test(value) || (/\$\{?PWD/i.test(raw) && shell.cwds.length > 1) ||
      (conditional && shell.vars.has(key) && shell.vars.get(key) !== value)
    shell.vars.set(key, unknown ? null : value)
  }
  if (ctx.ps) {
    const m = words.join(' ').match(/^\$(\w+) ?= ?(.*)$/s)
    if (!m) return words
    set(m[1], m[2])
    const eq = words[0].indexOf('=')
    return (eq < 0 ? words.slice(2) : [words[0].slice(eq + 1), ...words.slice(1)]).filter(Boolean)
  }
  const [first, ...others] = words
  if (first === 'for' && others[0]) shell.vars.set(others[0], null)
  if (first === 'read' || first === 'unset') others.filter((n) => /^\w+$/.test(n)).forEach((n) => shell.vars.set(n, null))
  const list = ['export', 'declare', 'local', 'readonly', 'typeset'].includes(first) ? others.filter((w) => !w.startsWith('-')) : words
  // In "S=x cmd $S" the command does not see the new value, so only a command that is all assignments counts.
  if (list.length && list.every((w) => /^\w+=/.test(w))) list.forEach((w) => set(w.slice(0, w.indexOf('=')), w.slice(w.indexOf('=') + 1)))
  return words
}

/**
 * Follows cd. The new folder replaces the old one only when the change is sure to happen. After "a && cd x" the old folder
 * comes back when the && chain ends, and in a script with blocks or loops both are kept.
 */
function changeDir(tool, args, shell, { conditional, hasBlocks }) {
  const to = args.filter((a) => !/^-./.test(a)).at(-1)
  const unknown = tool.startsWith('pop') || args.includes('-') || (to !== undefined && /[$`*?]/.test(to))
  if (unknown) { shell.cwds = union(shell.cwds, shell.seen); return }
  const from = shell.cwds
  const next = union(from.map((cwd) => path.resolve(native(cwd), native(to ?? os.homedir()))))
  shell.seen = union(shell.seen, next)
  if (hasBlocks) { shell.cwds = union(from, next); return }
  const exists = next.every((d) => fs.statSync(d, { throwIfNoEntry: false })?.isDirectory())
  if (conditional || !exists) shell.fallback = union(shell.fallback ?? [], from)
  shell.cwds = next
}

const lastName = (p) => p.replace(/[\\/]+$/, '').split(/[\\/]/).at(-1)

/** The files a copy writes: the destination, or the file it creates inside the destination folder. */
function copyTargets(tool, args, shell) {
  const operands = []
  let dest = null, intoFolder = false, links = false, named = false
  for (let i = 0; i < args.length; i++) {
    const a = args[i], [flag, inline] = a.split(/:(.*)/s)
    if (flag.length >= 3 && '-destination'.startsWith(flag.toLowerCase())) dest = inline ?? args[++i]
    else if (a.startsWith('--target-directory=')) { dest = a.slice(19); intoFolder = true }
    else if (tool === 'cp' && /^-[a-zA-Z]{0,3}t$/.test(a)) { dest = args[++i]; intoFolder = true }
    else if (a.startsWith('-')) {
      named ||= tool === 'copy-item' && !/^-(path|literalpath|recurse|force)$/i.test(a)
      links ||= /^(-[a-zA-Z]{0,3}[ls][a-zA-Z]{0,3}|--link|--symbolic-link)$/.test(a)
    } else if (!(tool === 'copy' && /^\/[a-z]$/i.test(a))) operands.push(a)
  }
  // A named parameter may take a value that looks like the destination, so every operand is then suspect.
  if (dest == null && named && operands.length > 2) return operands
  const sources = [...operands]
  dest ??= sources.length > 1 ? sources.pop() : null
  if (dest == null) return operands
  intoFolder ||= sources.length > 1 || /(^|[\\/])\.{0,2}$/.test(dest) ||
    shell.cwds.some((cwd) => fs.statSync(path.resolve(native(cwd), native(dest)), { throwIfNoEntry: false })?.isDirectory())
  const written = intoFolder ? sources.map((s) => `${dest.replace(/[\\/]+$/, '')}/${lastName(s)}`) : [dest]
  return links ? [...written, ...sources] : written // a link lets a later write reach the source
}

/** Checks the commands of one line in order. */
function checkLine(commands, ctx, shell, depth = 0) {
  if (depth > 5) return 'Command is nested too deeply to check.'
  const hasBlocks = commands.some((c) => BLOCK_WORDS.has(base(c[0])))
  const frames = [] // the state to return to when a subshell closes
  let cdBefore = null
  for (const command of commands) {
    let common = 0
    while (common < frames.length && frames[common].id === command.scope[common]) common++
    while (frames.length > common) shell = frames.pop().saved
    for (const id of command.scope.slice(common)) frames.push({ id, saved: clone(shell) })

    const { sep } = command
    if (cdBefore && (sep === '|' || sep === '&') && !ctx.ps) Object.assign(shell, cdBefore) // that cd ran in its own subshell
    if (sep !== '&&' && shell.fallback) { shell.cwds = union(shell.cwds, shell.fallback); shell.fallback = null }
    cdBefore = null

    const conditional = sep === '&&' || sep === '||' || hasBlocks || (ctx.ps && command.scope.length > 0)
    const words = assign(command, ctx, shell, conditional).map((w) => expand(w, ctx, shell))
    const before = clone(shell)
    const reason = checkCommand(words, ctx, shell, depth, { conditional, hasBlocks })
    if (reason) return reason
    if (shell.cwds.join() !== before.cwds.join()) cdBefore = before
  }
  return null
}

function checkCommand(words, ctx, shell, depth, flow) {
  // Redirections belong to the command, not to its arguments.
  const targets = [], w = []
  for (let i = 0; i < words.length; i++) {
    if (words[i] !== REDIRECT) w.push(words[i])
    else if (i + 1 < words.length) targets.push(words[++i])
  }
  while (w.length && (/^\w+=/.test(w[0]) || PREFIXES.includes(base(w[0])))) w.shift()
  const tool = w.length ? base(plain(w[0])) : '', args = w.slice(1)

  if (SHELLS.has(tool)) {
    const inline = args.filter((a) => /\s/.test(a) || tool === 'eval').map(plain).join(' ')
    if (/^-e(nc|ncodedcommand)?$/i.test(args.find((a) => /^-e/i.test(a)) ?? '') && /^(pwsh|powershell)$/.test(tool)) return 'Encoded PowerShell commands cannot be reviewed.'
    const r = inline && checkLine(parse(inline), { ...ctx, ps: /^(pwsh|powershell|iex|invoke-expression)$/.test(tool) }, clone(shell), depth + 1)
    if (r) return r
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
      for (const a of rest.filter((a) => !a.startsWith('-') && a !== '.').map(plain)) for (const cwd of shell.cwds) {
        const p = protectedArea(a, { ...ctx, cwd })
        if (p) return `${a} is protected (${p.name}). ${p.why}`
      }
    }
  }

  if (tool in DEPLOY) {
    const subs = DEPLOY[tool], sub = args.find((a) => !a.startsWith('-'))
    if (subs === null || subs.includes(sub)) return `"${tool}${sub ? ' ' + sub : ''}" reaches outside this machine. Runs never deploy or touch remote accounts.`
  }
  if (/^mvnw?$/.test(tool) && args.some((a) => /(^|:)deploy$/.test(a))) return 'mvn deploy publishes artifacts. Runs never deploy.'

  if (args.some((a) => /(^|[\\/])\.env(\.|$)/.test(a)) && tool !== 'git') return '.env files are off limits.'

  const inPlace = ['sed', 'perl'].includes(tool) && args.some((a) => /^-[a-z]*i/i.test(a) || a.startsWith('--in-place'))
  if (WRITERS.has(tool) || inPlace) targets.push(...args.filter((a) => !a.startsWith('-')).map((a) => a.replace(/^of=/, '')))
  if (COPIES.has(tool)) targets.push(...copyTargets(tool, args, shell))
  for (const t of targets.map(plain).filter((t) => !SINK.test(t))) {
    for (const cwd of shell.cwds) {
      const p = protectedArea(t, { ...ctx, cwd })
      if (p) return `${t} is protected (${p.name}). ${p.why}`
      const r = roleProblem(t, { ...ctx, cwd })
      if (r) return r
    }
  }
  if (CDS.has(tool)) changeDir(tool, args, shell, flow)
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
    return checkLine(parse(cmd), { ...ctx, ps: event.tool_name === 'PowerShell' }, newShell(ctx.cwd))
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
