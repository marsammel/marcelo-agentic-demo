import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { test } from 'node:test'
import { decide, readPolicy } from '../../.claude/hooks/guard.mjs'
import { ROOT } from '../../scripts/lib.mjs'

const areas = readPolicy(ROOT).areas
const at = (phase, unlocked = '') => ({ root: ROOT, policy: { areas, phase }, unlocked })
const bash = (command, o = at(1)) => decide({ tool_name: 'Bash', cwd: ROOT, tool_input: { command } }, o)
const write = (file_path, o = at(1)) => decide({ tool_name: 'Write', cwd: ROOT, tool_input: { file_path } }, o)

const BLOCKED = [
  'git push', 'git push origin main', 'git -C . push', 'git -C "C:/a b" push', 'git --git-dir=.git push',
  'git -c user.name=x push', 'git -c alias.p=push p', 'git config alias.p push', 'git config core.hooksPath x',
  'cd x && git push', 'true; git push', 'echo hi | git push', 'bash -c "git push"', "sh -c 'cd x; git push'",
  'pwsh -Command "git push"', 'pwsh -EncodedCommand ZwBpAHQA', 'eval git push', 'echo "$(git push)"', 'echo `git push`',
  'FOO=1 git push', 'env git push', '/usr/bin/git push', 'git.exe push', 'git \\\n push', 'if true; then git push; fi', '{ git push; }', 'f() { git push; }; f',
  'bash <<EOF\ngit push\nEOF', 'git commit --no-verify -m x',
  'aws s3 ls', 'az login', 'sam deploy', 'terraform apply', 'kubectl apply -f k8s/', 'docker push x', 'gh pr merge 1', 'mvn -q deploy', './mvnw deploy',
  'cat .env', 'cat ./app/.env.local', 'GUARD_UNLOCK=harness node scripts/gates.mjs', 'export GUARD_UNLOCK=harness',
  'echo {} > gates.json', 'echo {}>gates.json', 'echo x >> ./CLAUDE.md', "sed -i 's/a/b/' gates.json", 'rm -rf .claude', 'rm -rf scripts/',
  'mv scripts/gates.mjs /tmp/x', 'cp x docs/constitution.md', 'echo x | tee gates.json', 'git checkout HEAD~1 -- gates.json',
  'Set-Content -Path gates.json -Value x', 'cat > gates.json <<EOF\n{}\nEOF',
]
for (const c of BLOCKED) test(`blocks: ${JSON.stringify(c)}`, () => assert.ok(bash(c)))

const ALLOWED = [
  'git status', 'git diff main...HEAD', 'git commit -m "docs: explain why git push is blocked"', 'git log --grep push', 'git switch -c feature/push-api',
  'git checkout main', 'grep -rn "git push" docs', 'node scripts/gates.mjs', 'mvn -q verify', 'mvn dependency:tree', 'kubectl get pods', 'docker compose up -d',
  'terraform validate', 'cat gates.json', 'cat gates.json > /tmp/x', 'rm -rf legacy/target', 'mvn test 2>&1 | tail -5', 'echo hi 2>/dev/null',
  'cat > docs/notes.md <<EOF\ngit push is never allowed\nEOF', 'git add .gitignore',
]
for (const c of ALLOWED) test(`allows: ${JSON.stringify(c)}`, () => assert.equal(bash(c), null))

test('protects harness files from the file tools', () => {
  for (const f of ['gates.json', 'GATES.JSON', '.claude/settings.json', `${ROOT}/scripts/gates.mjs`, 'docs/../CLAUDE.md', 'tests/harness/guard.test.mjs']) assert.ok(write(f), f)
  for (const f of ['docs/architecture.md', 'parity/A.java', 'legacy/pom.xml', 'runs/M1-x/change.md']) assert.equal(write(f), null, f)
})
test('freezes the parity suite and the legacy app from phase 4', () => {
  for (const f of ['parity/src/test/java/A.java', 'legacy/pom.xml']) {
    assert.equal(write(f, at(3)), null)
    assert.ok(write(f, at(4)))
  }
})
test('the human can unlock one area without opening the others', () => {
  assert.equal(write('parity/A.java', at(4, 'parity')), null)
  assert.ok(write('gates.json', at(4, 'parity')))
})
test('PowerShell calls go through the same checks', () =>
  assert.ok(decide({ tool_name: 'PowerShell', cwd: ROOT, tool_input: { command: 'git -C . push' } }, at(1))))

const { roles } = readPolicy(ROOT)
const as = (agent_type, call, runActive = true) => decide({ cwd: ROOT, agent_type, ...call }, { root: ROOT, policy: { areas, phase: 4, roles, runActive } })
const W = (file_path) => ({ tool_name: 'Edit', tool_input: { file_path } }), B = (command) => ({ tool_name: 'Bash', tool_input: { command } })
const MAIN = 'modern/src/main/java/A.java', TEST = 'modern/src/test/java/ATest.java'
for (const [agent, yes, no] of [
  ['scout', ['runs/M9-x/scout-web.md'], [MAIN, TEST, 'runs/M9-x/change.md', 'docs/a.md']],
  ['architect', ['runs/M9-x/change.md'], [MAIN, TEST, 'runs/M9-x/state.json']],
  ['test-writer', [TEST], [MAIN, 'modern/pom.xml', 'runs/M9-x/change.md']],
  ['implementer', [MAIN, 'modern/pom.xml', 'compose.yml'], [TEST, 'docs/differences.md', 'legacy/pom.xml', 'gates.json']],
  ['reviewer', ['../copy/A.java'], [MAIN, TEST, 'runs/M9-x/review-1.md']],
  [undefined, ['runs/M9-x/review-1-security.md', 'docs/differences.md'], [MAIN, TEST]],
]) test(`role limits: ${agent ?? 'orchestrator (main session during a run)'}`, () => {
  for (const f of yes) assert.equal(as(agent, W(f)), null, `should allow ${f}`)
  for (const f of no) assert.ok(as(agent, W(f)), `should block ${f}`)
})
test('role limits also apply to shell writes', () => {
  assert.ok(as('implementer', B(`echo x > ${TEST}`)))
  assert.ok(as('reviewer', B(`sed -i s/a/b/ ${MAIN}`)))
  assert.ok(as('reviewer', B('rm -rf modern')))
  assert.equal(as('reviewer', B('rm -rf /tmp/copy')), null)
  assert.equal(as('implementer', B(`cat ${TEST}`)), null)
})
test('an unknown agent gets the orchestrator limits during a run', () => assert.ok(as('general-purpose', W(MAIN))))
test('outside a run, the main session can edit product code', () => assert.equal(as(undefined, W(MAIN), false), null))

const hook = (input) => spawnSync('node', [path.join(ROOT, '.claude/hooks/guard.mjs')], { input, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: ROOT, GUARD_UNLOCK: '' } })
test('the real hook exits 2 on a push and 0 on a safe command', () => {
  const run = (command) => hook(JSON.stringify({ tool_name: 'Bash', cwd: ROOT, tool_input: { command } }))
  assert.equal(run('git -C . push').status, 2)
  assert.match(run('git push').stderr, /BLOCKED/)
  assert.equal(run('git status').status, 0)
})
test('fails closed on input it does not understand', () => {
  for (const bad of ['', 'not json', '{}', '{"tool_name":"Bash","tool_input":{}}']) assert.equal(hook(bad).status, 2, bad)
})
