# The harness: three versions, and why

**Position:** newer models need less scaffolding. They don't need less verification.
Scaffolding tells a model *how* to work, and it goes stale as models improve. Verification checks *what came out*, and it doesn't.

## What the .NET runs showed
From the raw agent logs of `marcelo-gps-demo` and its review files. Its own dashboard says $28.14, because it counted some helper sessions twice. Costs are for D2, D3, D4 and D6; D1 is left out because its log lacks the orchestrator.

| Measured | Value |
|---|---|
| Cost of the four runs | $27.11 |
| Orchestrator (Opus main session) | $17.89, 66% |
| Adversarial review (Opus) | $6.17, 23% |
| Implementation and fixes (Haiku) | $0.24, 1% |
| Features where review found a blocker or major after the gates passed | 4 of 5 |
| Times the escalation to a bigger model was used | 0 of 5 |
| Runs that used parallel implementers | 2 of 5 |

Five small features are enough to choose what to try next, not to prove anything.

## Version 2: one session and a reviewer
| Version 1 | Version 2 | Reason |
|---|---|---|
| Planner, spec writer and implementer as separate agents | One session writes one page, then the code | Hand-offs cost more than the work. **Hypothesis, to be measured** |
| Waves, path ownership, worktrees, ports, escalation | Removed | Rarely or never used |
| Validator agent maps criteria to evidence | `acceptance evidence` gate reads the test reports | A script does it the same way every time, for free |
| Model edits `state.json` | Scripts write it | Saved totals hid the majors that reviews had found |
| Rules in prompts | Constitution, each rule with what enforces it | Shows which rules are real and which rely on judgement |
| Deny list for `git push` | Guard hook with tests | `git -C . push` matched an allow rule and no deny rule |
| Tests judged only by a reviewer | `mutants.mjs` breaks the reference on purpose and checks that the suite notices | Measures whether tests can fail |
| Missing pieces reported as SKIP | A due check without a command fails | Nothing goes missing quietly |
| Independent adversarial review | **Kept** | The part that found real defects |
| Human approves plan and merge | **Kept** | Accountability doesn't depend on model quality |

**What it did.** In its first real runs (M2b and M3a) it found real defects and its cost was easy to read. It also showed two faults:
- The third review of M3a blocked the run over digits in Sinhala and Myanmar script that Java 21 reads and Java 8 doesn't. No client sends them. The rule was
  followed and the result was useless, so severity now depends on what a real client would notice.
- It stopped to ask the human about small differences in the middle of the work. Now there are two questions, at the plan and at the merge.

## Version 3: an agent team
| Agent | Model | Reason to be a separate session |
|---|---|---|
| scout, up to 3 at once | Haiku | **Clean context.** Reads many files and hands over one page |
| architect | Opus | **Judgement.** Splits the work into packages with their own paths |
| test-writer | Sonnet | **Independence.** Writes tests without seeing the code, and can't edit the code |
| implementer, up to 3 at once | Haiku, then Sonnet | **Parallel work.** Can't edit the tests that judge it |
| reviewer, two lenses at once | Opus | **Independence.** Can't edit anything |

Each agent has a reason: independence, parallel work or a clean context. A step in a process isn't a reason, so there is still no validator agent: a script does that.

**What's new compared with version 1**
- **Roles are enforced, not requested.** The guard knows which agent is calling and checks every write against `.claude/roles.json`.
- **The plan is checked.** The `work packages` gate finds shared paths inside a wave, and changed files that nobody owns.
- **Every session is measured**: agent, task, model, time, tool calls and cost, in [`dashboard.html`](dashboard.html).

**What it costs.** More coordination than version 2. This demo uses a team to show how one is built and controlled. For a small change in real work, version 2 is the
better choice; a team pays off when the work splits into independent parts. The dashboard has the numbers to judge that.

## Layers
1. **Permissions** (`settings.json`): what Claude Code allows, asks about or denies.
2. **Guard hook** (`guard.mjs`): reads each shell command and file write before it runs, and checks what that agent may write. If it can't understand one, it blocks it.
3. **Gates** (`gates.mjs`): judge the result. The protected-files check uses the rules on `main`, so a branch can't loosen its own.
4. **Review**: a fresh context looks where the gates are blind.
5. **Human**: approves the plan and the merge.

**Known limits.** The guard is a seatbelt, not a sandbox: it doesn't inspect a script that Claude writes and then runs. Layer 3 catches
protected files changed that way, but not a push, so the real protection there is not giving the session push or cloud credentials.
`run.mjs human` records an approval; it can't prove who typed it. Before real use, add branch protection and a sandbox.

## The experiment
Deliver D4 (stale badge) again with this harness, from the commit just before D4. The old pipeline's result is already recorded: $3.09, about 10 minutes of agent time, one major found by review.
Compare cost, time, defects found by review, and defects found by a person afterwards. Then remove one part at a time, not several.
It's one feature, and the models may have changed since, so report it as an example, not a benchmark.
