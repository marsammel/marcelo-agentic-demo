# Scout: metrics of the agentic workflow

Read only. Scope: scripts/ (metrics, dashboard, template, usage, run, gates, prices), docs/metrics.md, harness.md, history/, reviews/, runs/*/state.json, runs/*/review-*.md. Numbers below were re-derived from state.json where noted.

## Facts

**What is measured today**
- Per closed run: cost of main session and subagents, wall minutes, gate runs failed, review rounds, found blocker/major/minor. `docs/metrics.md:9-17`. Built by `scripts/metrics.mjs:7-18`, total at `:29`. Total of 7 complete runs is $27.91, re-summed from `usage.cost` and it matches.
- Per piece of work (`usage.dispatches`): agent, task, model, start, end, seconds, turns, tool calls, tokens, cost. `scripts/usage.mjs:46-60`. Present only in M3a-java-21-build, M3b, M3c, M3d, M4. Shown in `docs/dashboard.html` (`scripts/dashboard.mjs:35`, template `:103-128`).
- Dashboard tiles: sessions, working time, most agents at once, waiting for human, cost, serious findings (`scripts/dashboard.template.html:133-138`). Cost and time bars by agent `:141-147`. Version table `:156-158`.
- Human waits: `run.mjs ask` stores `askedAt` (`scripts/run.mjs:66-69`), `run.mjs human` pairs it (`:75`).
- Gates: `state.gates` holds PASS/FAIL and failed names per gate run (`scripts/gates.mjs:42`), only while a run is active (`:40`).
- Prices: `scripts/prices.json` (USD per million tokens, checked 2026-12-29, line 3). Families opus, sonnet, haiku; `haiku-long` above 100k context (`scripts/usage.mjs:8-10`).
- .NET pipeline D1 to D6: `docs/history/dotnet-pipeline.json`. `docs/harness.md:7-11` gives $27.11 for D2, D3, D4, D6; re-derived from the stored numbers, it matches.

**Who calls or configures**
- `.claude/settings.json:6-8` allows `run.mjs`, `metrics.mjs`, `dashboard.mjs`. Running them at close is manual (`.claude/skills/marcelo-java-delivery/SKILL.md:44`). No gate checks that `docs/metrics.md` is fresh; `gates.json:2` is phase 5 and no gate starts at phase 6.
- Transcript registry: `.claude/hooks/session.mjs:8-13` writes `runs/.sessions.json` on SessionStart and UserPromptSubmit (`.claude/settings.json:30-35`). Gitignored (`.gitignore:12`). Holds 4 sessions: 297ea9dc (M2b, M3a, M3a-build), 6fc42be0 (M3b, M3c, M3d), 63192d39 (M4), fba74578 (no run).
- Review counts are typed by the orchestrator: `scripts/run.mjs:4`, `:60-65`. Max 3 rounds (`:17`). Each review file's line 1 reads "blocker X · major Y · minor Z".
- Protected from phase 1: `scripts/`, `.claude/`, `gates.json`, `tests/harness/` (`.claude/protected.json:2-5`). Orchestrator may write `runs/`, `docs/`, `backlog/`, `README.md` (`.claude/roles.json:3`).

**Work with no record**
- No `runs/` folder for H1, M0, M1, M2 (`backlog/README.md:7-10`). Their reviews, `docs/reviews/M1-review-1.md:1` (major 3, minor 8) and `docs/reviews/M2-review-1.md:1` (major 3, minor 9), are in no state.json.
- Session fba74578 is registered but appears in no run's `usage.parts`.
- Work before M2b's start (2026-12-29 18:04Z, M3a-java-21 start) is not in any run.
- M5-demo is running, `usage` null (`runs/M5-demo/state.json:12`). Its session ids are not in `runs/.sessions.json` as I read it.
- .NET D1 has no sessions (`dotnet-pipeline.json:6`, `:27`).

**Derivable, not shown**
- Human wait per run, from askedAt to answer: M3c plan 55.5 min, merge 208.8 min (264 of 323 wall min); M3b 31.9 and 115.9 (148 of 173); M4 9.9 and 3.3; M3d 0.9 and 1.5; M3a-java-21-build merge 1.2. Shown only as one tile.
- Gate failures: 0 FAIL in 16 gate runs. Gate seconds are computed (`gates.mjs:29`) but not stored.
- Findings fixed vs accepted: not stored. Only prose tables say "Fixed" or "Still open" (`runs/M3c-spring-boot/review-2-all.md:9-15`, `runs/M4-ci-kubernetes/review-2.md:34-38`). Accepted at merge: only M3a-java-21-build (`human[2].acceptOpen`).
- Cost by model: `usage.parts[].byModel` exists in every run, but no output aggregates it. Cost by agent is in the dashboard only.
- Differences approved: only in free-text notes (M3b merge; M3a-java-21-build plan). `docs/differences.md` has 11 numbered rows.
- Reviewer lenses: M3b, M3c, M3d, M4 have one review file per lens per round, but state has one entry per round.

## Traps

1. `metrics.mjs:13,18`: "Minutes" is closedAt minus startedAt. It includes human waits and the blocked gap. M3a-java-21-build's gap 19:42 to 20:02 is excluded from cost (`state.json` windows, lines 272-277) but counted in its 52 minutes.
2. Waits exist only if `run.mjs ask` ran first (`run.mjs:75`). M2b (both), M3a-java-21-build plan (both) have no askedAt. Waiting is understated, and the tile reads "not recorded" when no wait was logged (`template:135`).
3. Waits overlap agent spans. M4 plan was asked at 17:46:16, inside the orchestrator span 17:42:50 to 17:49:22. M3c plan at 23:05:55, inside 22:59:38 to 23:09:01. Subtracting waits from wall time is approximate.
4. "Working time" = first to last transcript event (`usage.mjs:56`). Idle time counts. M4 implementer T2: 42 min span for 14 turns. The tile sums parallel spans (`template:134`).
5. Helper start times look wrong. In M3a-java-21-build, the three reviewers and the second orchestrator all start at 19:12:58.088 (`state.json` lines 170, 183, 196, 209). That is before the plan approval (19:13:19) and before the first review (19:22:37). Their seconds (e.g. 1736) are overstated. Code cause: helper transcripts begin with a copy of another transcript (`usage.mjs:72-74`). Not confirmed.
6. Review counts are hand-typed (`run.mjs:63`) and never checked against the files. M3b state has minor 5 (behaviour lens), the security file has minor 3 (`runs/M3b-jakarta/review-1-security.md:1`). M3c round 1 state has minor 8, files have 6 plus 3.
7. Found counts are per round, not per defect. M3a-java-21-build's three blockers are three different findings (review-1 B1 names, review-2 B1 an incomplete fix, review-3 digit scripts). `metrics.mjs:23` says so. The dashboard "serious" tile counts blocker plus major only (`dashboard.mjs:33`), while metrics.md counts minors too.
8. M3a-java-21 (blocked, zero reviews) counts as judged with 0 serious findings (`dashboard.mjs:33`, `template:136`). "Not reviewed" reads as "clean".
9. "0 of N failed gate runs" cannot show failures outside an active run (`gates.mjs:40-42`), and it cannot show which gate failed on a rerun that passed.
10. Generation label is a default: `dashboard.mjs:30` uses `s.pipeline ?? 'single'`. M2b, M3a-java-21, M3a-java-21-build have no `pipeline` key, so they show as "2. One session and a reviewer" though M3a-build ran three reviewers.
11. Cost of blocked work is in the total. M3a-java-21 (blocked, no reason in state or change.md) costs $3.41 and is in the $27.91 (`metrics.mjs:16,29`). The feature was delivered again in M3a-java-21-build.
12. A blocked-then-reopened run keeps only `windows`. Its outcome reads "done", and the blocked close is not recorded as an event (`run.mjs:38-47`).
13. `tokensIn` = input plus cache writes plus cache reads (`usage.mjs:57`). Cache reads dominate: 8.35M in M3c's main session (`state.json` line 70). Not input tokens.
14. The model column shows the dominant model only and strips "-long" (`usage.mjs:55`). haiku-long is priced separately (`prices.json:10`).
15. Attribution is by time window only. Every session in `runs/.sessions.json` is read, and any events inside a window count toward that run (`run.mjs:24`, `usage.mjs:81-87`). Concurrent unrelated sessions would be charged to the run.
16. `session.mjs:7-13` read-modify-writes `runs/.sessions.json` with no lock, and `:15` swallows errors. A session can go missing from measurement without any sign.
17. Cost is an estimate at list prices (`docs/metrics.md:4`). Long-context tier only for haiku (`usage.mjs:9-10`). .NET costs are as stored (`dotnet-pipeline.json`). Helper entries are excluded (D2 1, D4 1, D6 11), yet the dashboard marks those runs complete (`dashboard.mjs:13`).
18. Usage is frozen at close. Later corrections need `run.mjs remeasure` (`run.mjs:48-56`), which needs the transcripts still on disk under `C:\Users\dev\.claude\projects`.

## Gaps that need a protected file (scripts/, .claude/, gates.json)
- Gate seconds and failing gate per attempt: `gates.mjs:29,42`.
- Review findings as ids with status (fixed, open, accepted) and lens: `run.mjs:63`, and a parser for the review files in `metrics.mjs`.
- Working time without idle, and cost by model: `usage.mjs:56`, `dashboard.template.html`.
- Waits for approvals that skipped `ask`: enforced only by `run.mjs:75`.
- Which sessions belong to which run, and gaps between windows: `run.mjs:24`.
- Reopen history: `run.mjs:38-47`.
- state.json write protection: `guard.mjs` has no state.json rule, and `roles.json:3` lets the orchestrator write `runs/`. Protection is convention only (`CLAUDE.md:12`). Changing that needs the human.
- Freshness check for `docs/metrics.md`: `gates.json`.

## Unknowns
- What fba74578 holds, and whether any of it is run work.
- True start of helper sessions (trap 5).
- Whether M3a-build's blocked gap hid gate failures.
- Whether transcripts for M2b, M3a, M4 still exist for `remeasure`.
- Why M5's sessions are not in `.sessions.json` yet, and whether they will be measured at close.
- Whether the approval notes are the human's own words (`docs/harness.md:68`).
- Which session holds M0 to M2 work, if any.
- Whether the .NET costs use the same prices as `prices.json`.
