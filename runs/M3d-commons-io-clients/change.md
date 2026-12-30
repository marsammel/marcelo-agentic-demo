# M3d Fixed commons-io, and the map and simulator on both apps

## Goal
`modern/` no longer ships the commons-io affected by CVE-2024-47554. `docker compose up` feeds the same positions to both apps, and the same map build can show either one.

## Decisions
- **Upgrade commons-io, don't remove it**, as decision 7 in `docs/architecture.md` says. Newest stable 2.x on Maven Central, at least 2.14.0. Legacy keeps 2.11.0: it is frozen, and it is the "before".
- **One map, one origin, a choice in the URL.** `http://localhost:5173/` shows legacy, as today; `http://localhost:5173/?app=modern` shows modern. Two tabs compare them.
  A second map on another port would need a new CORS origin, and legacy is frozen. The URL picks between two addresses fixed at build time. It never carries an address, so a link can't point the map at another server.
- **The simulator code doesn't change.** It already takes a list; only `compose.yml` does.
- **The restart policy goes to M4**, with the Kubernetes manifest. In compose, `modern` already waits for a healthy database, so the policy would add nothing to this goal.

## Out of scope
Restart policy, `legacy/`, `parity/`, new gates, CORS settings, both apps on one map, simulator argument checks

## Acceptance criteria
- **AC-1** The modern app shall run with commons-io 2.14.0 or later.
- **AC-2** If a body is over 10,485,760 bytes, then the modern app shall answer 413 and call no service; a body of exactly that size shall be accepted.
- **AC-3** When the map's origin (`http://localhost:5173`) calls the modern app, the app shall let it read, edit, delete and see error details; if the origin is another one, then it shall not.
- **AC-4** When the modern app receives what the simulator sends (devices without IMEI, batches of up to 100), it shall store the positions and answer with the `accepted` count; if one item is bad, then the rest shall still be stored.
- **AC-5** When the map asks for latest positions and trails, the modern app shall answer as the parity suite requires, with `parity/` unchanged.

## Evidence
| AC | Test |
|---|---|
| AC-1 | `DependencyTest.commons_io_has_the_fix` |
| AC-2 | `WebContractTest.bodies_over_10_mb_are_413` |
| AC-3 | `Cors.only_the_web_app_origin_is_allowed`, `Cors.the_web_app_can_edit_and_delete`, `Cors.the_web_app_can_read_errors` |
| AC-4 | `Devices.missing_or_blank_imei_is_an_explicit_null`, `Ingest.batch_limit_is_100`, `Ingest.one_bad_item_does_not_reject_the_batch` |
| AC-5 | `Latest.goes_by_recorded_time_not_arrival`, `Latest.is_sorted_by_name_ignoring_case_and_skips_silent_devices`, `Trail.goes_by_arrival_newest_first`, `Trail.limit_defaults_to_50_and_history_is_capped_at_200` |

**What the gates don't prove.** AC-3 to AC-5 show that modern accepts these clients, and they pass already. They don't show that the clients are pointed at it: no gate builds `web/`, runs its tests or starts the simulator.
These checks are therefore not criteria. They are run by hand, and their output goes to the merge checkpoint:
- **H-1** (T3, then a reviewer) In `web/`: `npm ci`, `npx vitest run`, `npm run lint` and `npm run build` pass. `chooseApi` answers legacy for no `app`, for an unknown one, and for `modern` when no modern address was built in.
- **H-2** (orchestrator, after the gates) `docker compose up --build -d --wait`. The simulator log shows `sent` for both apps on the same line. With `modern` stopped, legacy still shows `sent`; start `modern` again and it recovers.
- **H-3** (orchestrator) `/api/positions/latest` on :7001 and :8080 gives the same coordinates for Bus 101, Truck 7 and Van 23 at the same `recordedAt`. Start from empty databases (see Risks).
- **H-4** (human, at the merge) Both map URLs open in a browser, move, and name the right app in the legend.

## Work packages
| Package | Agent | Wave | Owns | Work |
|---|---|---|---|---|
| T1 | test-writer | 1 | `modern/src/test/java/com/example/gps/web/DependencyTest.java`, `web/src/test/` | Tests for AC-1 and `chooseApi` |
| T2 | implementer | 2 | `modern/pom.xml`, `modern/src/main/java/com/example/gps/web/JsonBody.java` | commons-io upgrade |
| T3 | implementer | 2 | `web/src/lib/api.ts`, `web/src/App.tsx`, `web/Dockerfile`, `compose.yml` | Map and simulator on both apps |

**Shared by T1 and T3**, exported from `web/src/lib/api.ts`: `chooseApi(search: string, legacy: string, modern: string | undefined): string`. `search` is `location.search`. It returns `modern` only when `app` is exactly `modern` and that address isn't empty; otherwise `legacy`.

**T1.** `DependencyTest`: plain JUnit, package `com.example.gps.web`. Read the version from the commons-io jar on the classpath (its `pom.properties`, or the manifest), not from `pom.xml`. Compare numbers, not text, and fail if no version is found.
It must fail on 2.11.0. `web/src/test/chooseApi.test.ts`: Vitest, importing from `../lib/api`; include an address given as `app`, which must answer `legacy`.

**T2.** Change the version and delete the "Outdated on purpose" comment. `JsonBody` changes only if the new version no longer compiles or `BoundedInputStream` behaves differently. Then use its builder, and keep reading at most `LIMIT + 1` bytes, after the content type check.
Build with `docker build modern`; leave the compose stack alone.

**T3.**
- `api.ts`: `API_URL` stays exported and becomes `chooseApi(...)` over `VITE_API_URL` (same fallback as now) and the new `VITE_MODERN_API_URL`. Vitest has no `location`, so read `globalThis.location?.search ?? ''`; `trail.test.ts` must pass unchanged.
- `App.tsx`: the legend also shows `API_URL`, always. Today a map on the wrong app looks normal.
- `Dockerfile`: a second `ARG`. `compose.yml`: that argument is `http://localhost:8080`; the simulator's `API` is `http://legacy:7001,http://modern:8080`, and it waits for both to be healthy. Update the first comment line with the second map URL.
- Do H-1. Don't start the stack: T2 may be building.

## Behaviour differences
None on the wire, so nothing for `docs/differences.md`. Map users see the address in the legend and can add `?app=modern`. Modern's database now gets simulator data.

## Risks and assumptions
- **The simulator disturbs parity.** It reports positions for every device it finds, including the suite's own. Run `docker compose stop simulator` before every gate run. This was already true for legacy; now it applies to modern too.
- **The three vehicles are created only in an empty app.** With leftovers in one database the apps show different fleets. For H-3, start with `docker compose down -v`. That deletes local demo data, so say so at the plan checkpoint.
- **The CVE details and the 2.x API come from the repo and from memory.** T2 confirms the version on Maven Central. The 413 test guards the one class whose behaviour matters.
- **The evidence gap is the human's to close.** The guard protects `gates.json`. A gate that builds `web/` and runs its tests would turn H-1 into evidence; I propose it for M4 with the CI work, not here.
- After the merge, the orchestrator updates `README.md` (line 30), decision 7 (the app also uses `BoundedInputStream`; modern is fixed, legacy isn't) and the backlog note (restart policy: M4).
