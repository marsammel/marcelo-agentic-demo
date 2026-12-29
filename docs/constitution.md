# Constitution

Seven rules that outrank every plan, prompt and deadline here. A human changes them in their own commit.
"Enforced by" says what actually stops a violation. Where it says *review*, only judgement does.

| # | Rule | Enforced by |
|---|---|---|
| 1 | **Behaviour is the contract.** Legacy and modern pass the same parity suite. A difference that a client could notice is allowed only if it is listed in `docs/differences.md` with a reason, and the human approves it at the merge. | Parity gates (phases 2 to 4), review |
| 2 | **No agent changes its own judge.** Harness files are protected from phase 1. The parity suite and the legacy app are frozen from phase 4. | `guard.mjs`, `protected files` gate |
| 3 | **Evidence, not claims.** Every acceptance criterion names a test, and that test must have run and passed. Tests are not disabled to get to green. | `acceptance evidence` and `no disabled tests` gates |
| 4 | **The author does not approve.** A reviewer with fresh context reads every change. Whoever writes the tests doesn't write the code. | `roles.json` in `guard.mjs`. `run.mjs close` refuses without a clean review, unless the human accepts what is open, in words |
| 5 | **Humans own what cannot be undone.** Merging needs approval. Runs never push, deploy or touch remote accounts. | `guard.mjs`, `settings.json`, `run.mjs close` |
| 6 | **Only synthetic data.** No real people, devices, IMEIs or secrets in code, tests, logs or prompts. | Review; secret scan from phase 5 |
| 7 | **Small and reversible.** One concern per change. Mechanical rewrites (OpenRewrite) and hand-made edits go in separate commits. | Review |

If two rules conflict, or a rule blocks the task, stop and ask.
