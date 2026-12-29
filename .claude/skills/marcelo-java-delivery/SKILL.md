---
name: marcelo-java-delivery
description: Delivers one backlog item in this repo from request to approved merge, with deterministic gates, an independent review and two human checkpoints. Use for "deliver M2", "/marcelo-java-delivery M2", or any change to product code (parity suite, legacy app, modern app).
---

# Deliver one change

You plan, write and fix the change yourself, in this session. The scripts judge it, a fresh reviewer attacks it,
and the human decides. How you do the work is up to you. These steps are not.

1. **Start.** From a clean, current `main`: `git switch -c feature/<id>`, then `node scripts/run.mjs start <id>-<slug> "<title>"`.

2. **Write `runs/<id>/change.md`.** One page: goal, what is out of scope, acceptance criteria, the test that will prove each
   one, risks. Ask only when a wrong guess would be expensive.
   **Checkpoint 1:** show it to the human in a few lines and wait. Record the answer with `run.mjs human plan …`.

3. **Build it.** Start with the tests in the evidence table. Use a subagent only to keep a large search out of your context.

4. **Run `node scripts/gates.mjs`** until it passes. If the same gate fails three times for the same reason, stop and explain.

5. **Commit, then review.** Start the `reviewer` agent with only the run id and the base branch. Don't tell it what you think of the
   change. Save its report as `runs/<id>/review-<n>.md` unedited, and record its counts with `run.mjs review …`.
   Fix every blocker and major, run the gates, commit, and review again. If you think a finding is wrong, show the human
   both sides; don't overrule it yourself. After three reviews the script stops you: close as `blocked` and ask.

6. **Checkpoint 2.** With a clean review, run the gates once more and show the human: acceptance criteria and their tests, what the
   review found and what you changed, any new entry in `docs/differences.md`, and `git diff --stat main`.
   Ask: merge, change or discard? Record the answer with `run.mjs human merge …`.

7. **Close.** On approval: `run.mjs close done`, commit, merge into `main` with `--no-ff`, then `node scripts/metrics.mjs` and commit that.
   Otherwise: `run.mjs close discarded` or `blocked`.
