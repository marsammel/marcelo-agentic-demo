import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { disabledTests, evidence, protectedFiles, readReports, workPackages } from '../../scripts/checks.mjs'
import { ROOT, readJson, writeJson } from '../../scripts/lib.mjs'
import { measureFile, measureRun } from '../../scripts/usage.mjs'

const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d }
const put = (root, f, text) => { const p = path.join(root, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text) }

test('evidence: an AC passes only when its named test ran and passed', (t) => {
  const root = tmp(t)
  put(root, 'runs/.active', 'M9-x')
  put(root, 'runs/M9-x/change.md', '- **AC-1** a\n- **AC-2** b\n- **AC-3** c\n- **AC-4** d\n- **AC-5** e\n\n| AC | Test |\n|---|---|\n| AC-1 | `DeviceTest.ok` |\n| AC-2 | `DeviceTest.broken` |\n| AC-3 | `DeviceTest.skipped` |\n| AC-4 | `DeviceTest.invented` |\n')
  put(root, 'app/target/surefire-reports/TEST-a.xml', '<testsuite><testcase name="ok" classname="com.x.DeviceTest"/><testcase name="broken" classname="com.x.DeviceTest"><failure/></testcase><testcase name="skipped" classname="com.x.DeviceTest"><skipped/></testcase></testsuite>')
  const problems = evidence(root)
  assert.equal(problems.length, 4)
  assert.ok(!problems.some((p) => p.startsWith('AC-1')))
  assert.match(problems.join('\n'), /AC-2.*failed[\s\S]*AC-3.*skipped[\s\S]*AC-4.*did not run[\s\S]*AC-5 has no test/)
})
test('evidence: a run without acceptance criteria fails', (t) => {
  const root = tmp(t)
  put(root, 'runs/.active', 'M9-x'); put(root, 'runs/M9-x/change.md', '# nothing')
  assert.equal(evidence(root).length, 1)
})
test('reports: the worst result wins when a test runs more than once', (t) => {
  const root = tmp(t)
  put(root, 'a/surefire-reports/1.xml', '<testcase name="t(int)[1]" classname="A"><error/></testcase>')
  put(root, 'a/surefire-reports/2.xml', '<testcase name="t(int)[2]" classname="A"/>')
  assert.equal(readReports(root).get('A.t'), 'failed')
})
test('disabled tests are reported', (t) => {
  const root = tmp(t)
  put(root, 'app/src/test/java/A.java', '@Disabled\n@Test void a(){}')
  put(root, 'web/a.test.ts', "it.skip('x', () => {})")
  put(root, 'app/src/main/java/B.java', '@Ignore class B {}')
  assert.equal(disabledTests(root).length, 2)
})
test('protected files: catches a change made by any route, and a branch cannot loosen its own policy', (t) => {
  const root = tmp(t), git = (...a) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { stdio: 'pipe' })
  put(root, 'gates.json', '{"base":"main","phase":1}')
  put(root, '.claude/protected.json', fs.readFileSync(path.join(ROOT, '.claude/protected.json'), 'utf8'))
  git('init', '-q', '-b', 'main'); git('add', '.'); git('commit', '-qm', 'x'); git('switch', '-qc', 'feature/a')
  assert.deepEqual(protectedFiles(root, ''), [])
  put(root, 'src/ok.txt', 'x'); assert.deepEqual(protectedFiles(root, ''), [])
  put(root, 'gates.json', '{"base":"main","phase":0}'); assert.equal(protectedFiles(root, '').length, 1)
  git('add', '.'); git('commit', '-qm', 'y'); assert.equal(protectedFiles(root, '').length, 1)
  put(root, 'scripts/new.mjs', 'x'); assert.equal(protectedFiles(root, '').length, 2)
  assert.deepEqual(protectedFiles(root, 'harness'), [])
})

const DAY2 = [{ from: '2026-01-01T12:00:00Z', to: '2026-01-03T00:00:00Z' }]
const msg = (id, model, timestamp, usage) => JSON.stringify({ type: 'assistant', timestamp, message: { id, model, usage } })
test('reports: names from the Node test runner are matched as written', (t) => {
  const root = tmp(t)
  put(root, 'parity/junit-reports/legacy.xml', '<testcase name="Health.returns_ok" time="0.1" classname="test"/>')
  assert.equal(readReports(root).get('Health.returns_ok'), 'passed')
})
test('parity runner: fails when no app answers, and refuses to test a leftover process', async (t) => {
  const server = http.createServer((_, res) => res.end('{}')).listen(0, '127.0.0.1')
  await once(server, 'listening'); t.after(() => server.close())
  const url = `http://127.0.0.1:${server.address().port}`
  const run = async (...a) => { const p = spawn('node', [path.join(ROOT, 'scripts/parity.mjs'), ...a]); let err = ''; p.stderr.on('data', (d) => { err += d }); const [code] = await once(p, 'close'); return { code, err } }
  const taken = await run('--url', url, '--start', 'node -e 0')
  assert.equal(taken.code, 1); assert.match(taken.err, /already answers/)
  const none = await run('--url', 'http://127.0.0.1:1')
  assert.equal(none.code, 1); assert.match(none.err, /No healthy app/)
})
test('usage: counts the window once, prices cache tiers, and never prices an unknown model as zero', (t) => {
  const root = tmp(t), f = path.join(root, 's.jsonl')
  const u = { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 2e6, cache_creation: { ephemeral_1h_input_tokens: 1e6 } }
  put(root, 's.jsonl', [msg('a', 'claude-opus-5-6', '2026-01-01T00:00:00Z', u), msg('b', 'claude-opus-5-6', '2026-01-02T00:00:00Z', { output_tokens: 1 }), msg('b', 'claude-opus-5-6', '2026-01-02T00:00:01Z', u)].join('\n'))
  const m = measureFile(f, DAY2)
  assert.equal(m.opus.turns, 1)
  assert.equal(+m.opus.cost.toFixed(4), 4 + 5 + 8 + 0.2 + 20)
  put(root, 'n.jsonl', msg('c', 'claude-new-9', '2026-01-02T00:00:00Z', u))
  const r = measureRun({ x: path.join(root, 'n.jsonl') }, DAY2)
  assert.equal(r.complete, false); assert.equal(r.cost, null)
})
test('usage: a run with no main-session data is marked incomplete', () => assert.equal(measureRun({}, DAY2).complete, false))

test('gates: a due gate with no command fails, and a run cannot close without gates, review and approval', (t) => {
  const root = tmp(t)
  for (const d of ['scripts', '.claude', 'runs/_templates']) fs.cpSync(path.join(ROOT, d), path.join(root, d), { recursive: true })
  fs.mkdirSync(path.join(root, 'docs'))
  const cfg = readJson(path.join(ROOT, 'gates.json'))
  const run = (s, ...a) => spawnSync('node', [path.join(root, 'scripts', s), ...a], { encoding: 'utf8' })
  const ok = { name: 'ok', from: 1, run: 'node -e 0' }
  writeJson(path.join(root, 'gates.json'), { ...cfg, gates: [ok] })
  assert.equal(run('run.mjs', 'start', 'M9-x', 'X').status, 0)
  assert.match(run('run.mjs', 'close', 'done').stderr, /last gate run/)
  assert.equal(run('gates.mjs').status, 0)
  assert.match(run('run.mjs', 'close', 'done').stderr, /no independent review/)
  run('run.mjs', 'human', 'merge', 'approved')
  assert.equal(run('run.mjs', 'review', '--blocker', '0', '--major', '1', '--minor', '0').status, 0)
  run('gates.mjs')
  assert.match(run('run.mjs', 'close', 'done').stderr, /open blocker or major/)
  assert.match(run('run.mjs', 'human', 'merge', 'approved', '--accept-open').stderr, /needs/)
  run('run.mjs', 'review', '--blocker', '0', '--major', '0', '--minor', '2')
  assert.match(run('run.mjs', 'close', 'done').stderr, /gates again/)
  run('gates.mjs')
  assert.match(run('run.mjs', 'close', 'done').stderr, /not approved the merge since/)
  run('run.mjs', 'ask', 'merge'); run('run.mjs', 'human', 'merge', 'approved')
  assert.equal(run('run.mjs', 'close', 'blocked').status, 0)
  assert.equal(run('run.mjs', 'reopen', 'M9-x').status, 0)
  assert.equal(run('run.mjs', 'close', 'done').status, 0)
  assert.match(run('run.mjs', 'reopen', 'M9-x').stderr, /Only a blocked run/)
  const saved = readJson(path.join(root, 'runs/M9-x/state.json'))
  assert.ok(saved.human.at(-1).askedAt); assert.equal(saved.windows.length, 1)
  assert.match(run('metrics.mjs').stdout, /incomplete[\s\S]*0 \/ 1 \/ 2[\s\S]*0 of 1/)
  writeJson(path.join(root, 'gates.json'), { ...cfg, gates: [ok, { name: 'later', from: 1, run: null }] })
  assert.equal(run('gates.mjs').status, 1)
  writeJson(path.join(root, 'gates.json'), { ...cfg, phase: 3, gates: [ok, { name: 'over', from: 2, until: 2, run: null }] })
  assert.equal(run('gates.mjs').status, 0)
})

test('close: findings can stay open only when the human accepts them in words', (t) => {
  const root = tmp(t)
  for (const d of ['scripts', '.claude', 'runs/_templates']) fs.cpSync(path.join(ROOT, d), path.join(root, d), { recursive: true })
  writeJson(path.join(root, 'gates.json'), { ...readJson(path.join(ROOT, 'gates.json')), gates: [{ name: 'ok', from: 1, run: 'node -e 0' }] })
  const run = (s, ...a) => spawnSync('node', [path.join(root, 'scripts', s), ...a], { encoding: 'utf8' })
  run('run.mjs', 'start', 'M9-x', 'X'); run('run.mjs', 'review', '--blocker', '1', '--major', '0', '--minor', '0'); run('gates.mjs')
  assert.equal(run('run.mjs', 'human', 'merge', 'approved', 'fine, nobody sends that', '--accept-open').status, 0)
  assert.equal(run('run.mjs', 'close', 'done').status, 0)
})
test('work packages: finds shared paths and changes without an owner', (t) => {
  const root = tmp(t), plan = (rows) => put(root, 'runs/M9-x/change.md', `| Package | Agent | Wave | Owns | Work |\n|---|---|---|---|---|\n${rows}`)
  put(root, 'runs/.active', 'M9-x')
  plan('| T1 | test-writer | 1 | `modern/src/test/` | x |\n| T2 | implementer | 2 | `modern/src/main/`, `modern/pom.xml` | x |')
  assert.deepEqual(workPackages(root, ['modern/pom.xml', 'modern/src/test/A.java', 'docs/a.md']), [])
  assert.match(workPackages(root, ['web/a.ts'])[0], /belongs to no package/)
  plan('| T1 | implementer | 1 | `modern/src/` | x |\n| T2 | implementer | 1 | `modern/src/main/` | x |')
  assert.match(workPackages(root, [])[0], /T1 and T2 share/)
  plan(''); assert.equal(workPackages(root, []).length, 1)
  put(root, 'runs/M9-x/state.json', '{}'); assert.deepEqual(workPackages(root, []), [], 'runs from before the agent team are not judged by this')
})
test('usage: one row per agent session, with its role, task, time and tools', (t) => {
  const root = tmp(t), at = (m) => `2026-01-02T00:0${m}:00Z`, u = { input_tokens: 9000, output_tokens: 9000 }
  const line = (o) => JSON.stringify(o), user = (m, content) => line({ type: 'user', timestamp: at(m), message: { content } })
  const reply = (m, id, model, content = []) => line({ type: 'assistant', timestamp: at(m), message: { id, model, usage: u, content } })
  put(root, 's.jsonl', [user(0, 'deliver M9'), reply(1, 'a', 'claude-sonnet-5-6'), user(6, 'approved'), reply(7, 'b', 'claude-sonnet-5-6')].join('\n'))
  put(root, 's/subagents/agent-1.jsonl', [user(1, '[run:M9-x] [agent:implementer] [task:T2]\ngo'), reply(2, 'c', 'claude-haiku-5-5', [{ type: 'tool_use', id: 't1' }]),
    user(2, [{ type: 'tool_result', content: 'ok' }]), reply(3, 'd', 'claude-haiku-5-5', [{ type: 'tool_use', id: 't2' }]),
    user(4, '[run:M9-x] [agent:implementer] [task:fix T2]\nagain'), reply(5, 'e', 'claude-haiku-5-5')].join('\n'))
  put(root, 's/subagents/agent-2.jsonl', [user(1, 'review it'), reply(3, 'f', 'claude-opus-5-6')].join('\n'))
  put(root, 's/subagents/agent-2.meta.json', '{"agentType":"reviewer"}')
  const r = measureRun({ s: path.join(root, 's.jsonl') }, DAY2)
  assert.deepEqual(r.dispatches.map((d) => [d.agent, d.task, d.model, d.seconds, d.tools]), [
    ['orchestrator', null, 'sonnet', 60, 0], ['reviewer', null, 'opus', 120, 0], ['implementer', 'T2', 'haiku', 120, 2],
    ['implementer', 'fix T2', 'haiku', 60, 0], ['orchestrator', null, 'sonnet', 60, 0]])
  assert.equal(+r.dispatches.reduce((n, d) => n + d.cost, 0).toFixed(3), +r.cost.toFixed(3))
})
test('usage: a helper session that starts with a copy of another transcript is not counted twice', (t) => {
  const root = tmp(t), u = { input_tokens: 9000, output_tokens: 9000 }
  const line = (m, id) => JSON.stringify({ type: 'assistant', timestamp: `2026-01-02T00:0${m}:00Z`, message: { id, model: 'claude-opus-5-6', usage: u } })
  put(root, 's.jsonl', line(0, 'a'))
  put(root, 's/subagents/agent-0copy.jsonl', [line(1, 'b'), line(2, 'c')].join('\n'))
  put(root, 's/subagents/agent-1more.jsonl', [line(1, 'b'), line(2, 'c'), line(5, 'd')].join('\n'))
  put(root, 's/subagents/agent-2real.jsonl', [line(1, 'b'), line(2, 'c')].join('\n'))
  put(root, 's/subagents/agent-2real.meta.json', '{"agentType":"reviewer"}')
  const r = measureRun({ s: path.join(root, 's.jsonl') }, DAY2)
  assert.deepEqual(r.dispatches.map((d) => [d.agent, d.turns, d.seconds]), [['orchestrator', 1, 0], ['reviewer', 2, 60], ['helper', 1, 0]])
})
