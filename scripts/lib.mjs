import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const readJson = (f, fallback) => {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch (e) { if (fallback !== undefined && e.code === 'ENOENT') return fallback; throw e }
}
export const writeJson = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 2) + '\n')
export function walk(dir, keep, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules', '.worktrees'].includes(e.name)) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, keep, out)
    else if (keep(p.replace(/\\/g, '/'))) out.push(p)
  }
  return out
}
export function activeRun(root = ROOT) {
  const f = path.join(root, 'runs/.active')
  if (!fs.existsSync(f)) return null
  const id = fs.readFileSync(f, 'utf8').trim()
  return { id, dir: path.join(root, 'runs', id), file: path.join(root, 'runs', id, 'state.json') }
}
