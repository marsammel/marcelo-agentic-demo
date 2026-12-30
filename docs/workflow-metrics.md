# What the agent workflow measured

Written by hand from `runs/*/state.json` and the review files. The generated table is [metrics.md](metrics.md), and each agent session is in [dashboard.html](dashboard.html).
All eight runs are closed.

## Eight runs

| Run | Outcome | Cost | Minutes | Waiting for the human | Gate runs | Review rounds | Blocker / major / minor |
|---|---|---|---|---|---|---|---|
| M2b review fixes | done | $1.75 | 49 | not recorded | 2 | 1 | 0 / 0 / 5 |
| M3a Java 21 | blocked, not reviewed | $3.41 | 18 | not recorded | 0 | 0 | none looked |
| M3a Java 21, built again | done | $4.22 | 52 | 1 (merge only) | 4 | 3 | 3 / 0 / 5 |
| M3b Jakarta | done | $4.54 | 173 | 148 | 2 | 1 | 0 / 0 / 5 |
| M3c Spring Boot | done | $7.71 | 323 | 264 | 3 | 2 | 0 / 1 / 11 |
| M3d commons-io, clients | done | $2.79 | 18 | 2 | 2 | 1 | 0 / 0 / 3 |
| M4 CI and Kubernetes | done | $3.49 | 70 | 13 | 3 | 2 | 0 / 1 / 14 |
| M5 demo | done | $3.03 | 39 | 10 | 2 | 1 | 0 / 0 / 6 |
| **Total** | | **$30.93** | | | **18, none failed** | **11** | **3 / 2 / 49** |

Sources, in each `state.json`: `usage.cost`, `startedAt` and `closedAt`, `human[].askedAt` and `at`, `gates`, `reviews`.

## Where the money went
**By model** (`usage.parts[].byModel`, all eight runs)

| Model | Cost | Share |
|---|---|---|
| Opus | $22.17 | 72% |
| Sonnet | $7.85 | 25% |
| Haiku | $0.92 | 3% |

**By agent** (`usage.dispatches`, the six runs that have it: M3a built again to M5, $25.78)

| Agent | Sessions | Cost | Share |
|---|---|---|---|
| reviewer | 15 | $11.57 | 45% |
| orchestrator | 32 | $7.57 | 29% |
| architect | 5 | $3.63 | 14% |
| test-writer | 7 | $2.09 | 8% |
| implementer | 11 | $0.50 | 2% |
| scout | 12 | $0.41 | 2% |
| web-fetch | 1 | $0.01 | under 1% |

In these six runs, implementer sessions were 2% of the cost. Review and coordination were most of it.

## What review found that passing gates had not
- **M3c, major:** a form-encoded request skipped the size limit and could exhaust the heap (`runs/M3c-spring-boot/review-1-security.md`).
- **M4, major:** during a database outage under load, Kubernetes would have killed an app that would have recovered (`runs/M4-ci-kubernetes/review-1-behaviour.md`).

The three blockers in the second M3a run were Java 8 to 21 differences that were missing or misstated in `docs/differences.md`, such as sort order for some scripts. The reviewers judged their real impact close to nil.

## Not recorded
- H1, M0, M1 and M2 have no run, so no cost or time. M1 and M2 have review files in `docs/reviews/`.
- How long each gate took, and which findings were fixed or accepted. Only the review files say, in prose.
- Waits where `run.mjs ask` wasn't run first.

## Numbers that mislead
- **Minutes include waiting for the human.** Subtracting the wait is only approximate, because agents sometimes worked during it.
- **A session's time runs from its first event to its last**, so idle time counts.
- **Cost is an estimate at list prices** (`scripts/prices.json`), not a bill. It includes the blocked run.
- **Findings count once per round.** Recorded counts were typed by the orchestrator after removing duplicates, and nothing checks them against the files.
- **"No gate run failed" covers only gate runs made while a run was active.** Failures inside an agent's own session aren't counted.
- **Helper times in the second M3a run look overstated:** several start before the step that launched them.
- **No time saved and no productivity figure.** There is no baseline. The .NET costs in [harness.md](harness.md) are for a different app.
