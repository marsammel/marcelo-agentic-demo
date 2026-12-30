blocker 0 · major 0 · minor 3

Lens: behaviour, HEAD 84e41c0. I found no reason to block the merge.

## Minor

**1. No test covers the wiring that makes `?app=modern` work.** `web/src/lib/api.ts:12-18`
- `chooseApi` is well tested, but the code that feeds it is not. In a copy I broke it in two ways: ignoring the page's query, and misspelling `VITE_MODERN_API_URL`. Both times all 52 Vitest tests still passed.
- With either break, `?app=modern` would show legacy. Only the legend would reveal it.
- The wiring works today (see the browser check below). `change.md` already says no gate covers `web/`. The proposed M4 web gate needs a test of `API_URL` itself, or it will miss this too.

**2. An unresponsive modern app slows legacy's updates.** `simulator/simulator.mjs`, now that `compose.yml` lists both apps
- The simulator waits for both apps before its next round, with a 5 s timeout per request.
- When modern was stopped in H-2, the log goes from 04:35:31 to 04:35:38 and then 04:35:44, instead of every 2 s. Legacy kept receiving data, and these gaps are well under the map's 30 s stale limit.
- This affects only the demo, not the wire contract, so it needs no line in `docs/differences.md`. It is worth knowing if someone stops modern during a demo.

**3. Two docs become wrong at the merge.**
- `README.md:30` still says "For now the map and the simulator use legacy only."
- `docs/architecture.md` decision 7 says the app only calls `IOUtils`, but modern also uses `BoundedInputStream`.
- The plan already assigns both to the orchestrator after the merge. This is only a reminder.

## What held up

**The Java tests can fail.** I built `modern/` with Docker in a clone outside the repo. The unchanged code passed, and every break was caught:

| Break | Caught by |
|---|---|
| commons-io 2.11.0 | `DependencyTest` |
| commons-io 2.13.0 | `DependencyTest` |
| Read `LIMIT` bytes instead of `LIMIT + 1` | `bodies_over_10_mb_are_413` |
| Remove the size check | `bodies_over_10_mb_are_413` |
| `>=` instead of `>` | `bodies_over_10_mb_are_413` |

**The `chooseApi` tests can fail.** Ignoring case, matching a substring, taking an address from the URL and dropping the empty-address check were each caught.

**commons-io (AC-1, AC-2), on the running stack**
- The running modern jar contains `commons-io-2.22.0.jar` and no other commons-io.
- I sent PUT and ingest bodies for an unknown device, both with a length and chunked. At exactly 10,485,760 bytes both apps answer the normal 404. One byte more gives 413 on modern.
- Legacy answers 500 to the larger body when the length is sent, as entry 8 says. When it is chunked, legacy dropped the connection on my Node client. That is legacy behaviour with the same cause as entry 8, not something this change introduced.
- An empty body gives the same 400 on both.

**Map**
- H-1 repeated in the clone: `npm ci`, 52 tests, lint and build all pass. The bundle's file name hash matches the one being served.
- In headless Edge, `/` and `/?app=http://evil.test` show `http://localhost:7001` in the legend, and `/?app=modern` shows `http://localhost:8080`. Each page lists the three vehicles, with no offline banner.
- I did not check movement, because the simulator is stopped, or how the page looks. H-4 still needs the human.

**CORS (AC-3).** Preflights for PUT and DELETE from the map's origin give the same answer on both apps. I did not retest other origins.

**Simulator and positions**
- The simulator log matches H-2: both apps on one line, legacy still fed while modern was down, then recovery.
- The H-3 data matches on both apps, including speed, heading and `recordedAt`.
- `parity/` and `legacy/` have no changes. I did not rerun the parity suite, so for AC-4 and AC-5 I rely on the recorded gate run plus these checks.

## State and guard notes
- The stack is still up with three devices in each app. My requests stored nothing. The repo is clean, and I removed the one image I built.
- The guard hook blocked five of my commands. It treats the source of a `cp` as a write target, so I could not copy `modern/` or `web/` that way. Its message and `roles.json` allow copies outside the repo, so I used `git clone` into the scratchpad instead. The other blocks were a misread `2>&1` and a relative path, which I rewrote. I wrote nothing inside the repo. The human may want to fix the `cp` case.
- My working copy is `C:\Users\dev\AppData\Local\Temp\claude\s\723100436594\scratchpad\m3d`. The scripts there are `mutate.mjs`, `webmut.mjs` and `live.mjs`.
