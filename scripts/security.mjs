#!/usr/bin/env node
// The security scan, the same on a laptop and in CI. Exit 0 = nothing HIGH or CRITICAL that has a fix.
//   1. the repository: locked dependencies, secrets and container settings
//   2. the modern image: the jar that really ships, and its operating system
// legacy/ is left out on purpose: it keeps the vulnerable library as the "before" (docs/architecture.md, decision 7).
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ROOT } from './lib.mjs'

// By digest, never by a tag alone: Trivy's own releases were tampered with in March 2026 (CVE-2026-33634).
const TRIVY = 'aquasec/trivy:0.77.0@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36'
const RULES = ['--severity', 'HIGH,CRITICAL', '--ignore-unfixed', '--exit-code', '1', '--no-progress']

const docker = (...args) => spawnSync('docker', args, { cwd: ROOT, stdio: 'inherit' }).status === 0
const trivy = (folder, ...args) => docker('run', '--rm', '-v', `${folder}:/scan:ro`, '-v', 'gps-trivy-cache:/root/.cache', TRIVY, ...args)

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'gps-scan-'))
const failed = []
try {
  if (!trivy(ROOT, 'fs', '--scanners', 'vuln,secret,misconfig', '--offline-scan', '--skip-dirs', 'legacy', '--skip-dirs', '**/node_modules', '--skip-dirs', '**/target', ...RULES, '/scan')) failed.push('repository')
  // Built and saved to a file, so Trivy never needs access to the Docker socket.
  if (!docker('build', '--pull', '-t', 'gps-modern:scan', 'modern') || !docker('save', '-o', path.join(out, 'modern.tar'), 'gps-modern:scan')) failed.push('modern image (not built)')
  else if (!trivy(out, 'image', '--input', '/scan/modern.tar', '--scanners', 'vuln', ...RULES)) failed.push('modern image')
} finally {
  fs.rmSync(out, { recursive: true, force: true })
}
console.log(failed.length ? `security scan: FAIL (${failed.join(', ')})` : 'security scan: PASS')
process.exit(failed.length ? 1 : 0)
