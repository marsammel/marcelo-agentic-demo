---
name: marcelo-java-delivery
description: Delivers one backlog item in this repo with a team of agents (scout, architect, test-writer, implementer, reviewer), deterministic gates and two human checkpoints. Use for "deliver M3b", "/marcelo-java-delivery M3b", or any change to product code (modern app, web, simulator).
---

# Deliver one change with the agent team

You are the **orchestrator**. You start agents, run the gates, keep the record and talk to the human. You don't write product code or tests;
the guard blocks it during a run.

| Agent | Model | Why it is a separate session |
|---|---|---|
| `scout` ×1–3 | Haiku | Reads a lot, reports a page. Keeps the reading out of everyone else's context |
| `architect` | Opus | A planning mistake is the most expensive one |
| `test-writer` | Sonnet | Writes the tests without seeing the code they will judge |
| `implementer` ×1–3 | Haiku | Clear packages, in parallel. Goes to Sonnet when it gets stuck |
| `reviewer` ×2 | Opus | Didn't write it, wasn't told what to think of it |

**Start every agent's prompt with this line.** The dashboard reads it:
`[run:<run id>] [agent:<name>] [task:<area, package or lens>]`
Start agents that can work at the same time in a single message.

## The human is asked twice, and only twice
At the plan and at the merge. In between, decide, write down what you decided, and go on. New behaviour differences, doubts about a finding and
small trade-offs all wait for the merge checkpoint. Stop early only if you can't continue without breaking the constitution.
Run `run.mjs ask plan` or `run.mjs ask merge` just before you ask, and `run.mjs human …` with their answer. That measures waiting time.

## Steps
1. **Start.** From a clean `main`: `git switch -c feature/<id>`, then `node scripts/run.mjs start <id>-<slug> "<title>"`.
2. **Scout.** Split what the item touches into one to three areas and start a scout for each.
3. **Plan.** Start the `architect`. Check that the page is complete and that packages in one wave don't share paths.
   **Checkpoint 1:** goal, criteria, packages and waves, risks, in ten lines or fewer.
4. **Build, wave by wave.** Start the wave's agents together. When all are back, commit the wave.
5. **Gates.** `node scripts/gates.mjs`. Send each failure, with its output, to the owner of the path. After the same package fails twice, start its
   implementer with the model set to `sonnet`. After four failed gate runs, go to step 7 with what you have.
6. **Review.** Commit, then start two reviewers together, lenses `behaviour` and `security`. For a change of one small file, one reviewer without a lens
   is enough. Give them the run id and the base branch, not your opinion. Save each report unedited as `runs/<id>/review-<n>-<lens>.md`,
   remove duplicates, and record the round once with `run.mjs review …`.
   Blockers and majors go to their owners; then gates, commit, and one reviewer for the next round. Three rounds at most.
   Write proposed lines for `docs/differences.md` as "proposed".
7. **Checkpoint 2.** Gates once more, then show: criteria and tests, what review found and what changed, proposed differences,
   anything still open and why you'd accept it or not, `git diff --stat main`, and time and cost by agent from `run.mjs usage`.
   Ask: merge, change or discard? If they accept with findings open: `run.mjs human merge approved "<their words>" --accept-open`.
8. **Close.** `run.mjs close done`, commit, merge into `main` with `--no-ff`, then `node scripts/metrics.mjs`, `node scripts/dashboard.mjs`, and commit those.
   Otherwise `run.mjs close discarded` or `blocked`.

Run this session on Sonnet (`/model sonnet`) and start it fresh: coordinating means rereading the same context many times.
