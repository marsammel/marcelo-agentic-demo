import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import os from 'node:os'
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

// False positives that reviewers hit in M3c and M3d. A reviewer may write nothing in the repo, so it shows them best.
const review = (command) => as('reviewer', { tool_name: 'Bash', tool_input: { command } })
for (const c of [
  // Copying a stream to another is not a write to a file.
  'mvn test 2>&1 | tail -5', 'ls >&2', 'node x.mjs > /tmp/o.txt 2>&1', 'rm -rf /tmp/copy 2>/dev/null',
  // cp reads its sources.
  'cp -r modern /tmp/copy', 'cp modern/pom.xml web/package.json /tmp/copy/', 'cp -t /tmp/copy modern/pom.xml',
  'Copy-Item -Path modern/pom.xml -Destination /tmp/copy', 'cp modern/pom.xml /tmp/copy 2>/dev/null',
  // A relative path belongs to the folder the command moved to.
  'cd /tmp && echo x > notes.txt', 'mkdir -p /tmp/rev && cd /tmp/rev && rm -rf modern', `cd "${os.tmpdir()}"; rm -rf modern`,
  // Variables with a known value.
  'S=/tmp/rev; echo x > $S/a.txt', 'S="/tmp/rev" && mkdir -p "$S" && cp -r modern "$S/"', 'export S=/tmp/rev; cd "${S}" && rm -rf modern',
  'echo x > ~/notes.txt',
]) test(`reviewer may: ${JSON.stringify(c)}`, () => assert.equal(review(c), null))

// The same fixes must not open a way in.
for (const c of [
  'echo x 2>gates.json', 'echo x &> gates.json', 'echo x >& gates.json', 'echo x >| gates.json', '> gates.json',
  'cp /tmp/x gates.json 2>/dev/null', 'cp /tmp/gates.json .', 'cp /tmp/CLAUDE.md ./', 'cp -t scripts /tmp/a', 'cp -r /tmp/.claude .', 'cp -l gates.json /tmp/x',
  'cd scripts && rm gates.mjs', 'cd docs; echo x > constitution.md', 'cd /no-such-dir; rm gates.json', 'false && cd /tmp; rm gates.json',
  '(cd /tmp); rm gates.json', '(cd /tmp && ls) && rm gates.json', 'cd /tmp | rm gates.json', 'if false; then cd /tmp; fi; rm gates.json',
  'cd /tmp && cd - && rm gates.json', 'S=scripts; rm $S/gates.mjs', 'F=gates.json; echo x > "$F"', 'G=git; $G push',
  'echo x > $CLAUDE_PROJECT_DIR/gates.json', 'echo x > "$PWD/gates.json"',
]) test(`still blocks: ${JSON.stringify(c)}`, () => assert.ok(bash(c)))

// A variable the guard cannot resolve, or one in single quotes, stays as written and is judged as a path in the repo.
for (const c of ['echo x > $UNKNOWN/a', "echo x > '$HOME/a'", 'S=/tmp; S=$(pwd); echo x > $S/a', 'S=/tmp rm $S/a', 'S=/tmp; for S in modern; do rm -rf $S; done'])
  test(`reviewer may not: ${JSON.stringify(c)}`, () => assert.ok(review(c)))

test('PowerShell assignments give a value, and the command on the right is still checked', () => {
  const ps = (command) => as('reviewer', { tool_name: 'PowerShell', tool_input: { command } })
  assert.equal(ps('$S = "/tmp/rev"; echo x > $S/a.txt'), null)
  assert.equal(ps('$s="/tmp/rev"; Remove-Item $S/a.txt'), null)
  for (const c of ['$x = Remove-Item gates.json', '$x=Remove-Item gates.json', '$S = "modern"; Remove-Item -Recurse $S']) assert.ok(ps(c), c)
})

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
