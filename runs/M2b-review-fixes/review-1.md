blocker 0 · major 0 · minor 5

Reviewed 59a2ca1 against main in the isolated clone. I found no reason to block the merge. All three majors from the M2 review are fixed, and the new tests fail when I break the behaviour they cover. M1 major 3 (the allow rule in `.claude/settings.json`) is still open. change.md puts it out of scope for the human to change.

## Minor

1. **"Different devices are not affected" is not true under heavy load.** (`runs/M2b-review-fixes/change.md`, Risks)
   - **Cause (from reading, not isolated):** a request waiting for a device lock appears to hold one of the 20 pooled connections (`legacy/server/wildfly/configure.cli`, `max-pool-size=20`). More than about 20 simultaneous writes to one device then slow writes to every other device.
   - **Measured:** time for one write to another device while N batches hit a single device. Median of 5 rounds, one run per version. The old app had just started and the new one had a warm-up pass, so treat the ratios as approximate.

   | Load on one device | Before (main) | After |
   |---|---|---|
   | 19 requests of 10 | 10 ms | 6 ms |
   | 40 requests of 10 | 11 ms | 86 ms |
   | 40 requests of 100 | 149 ms | 715 ms |
   | 200 requests of 100 | 773 ms, and 183 of 1000 hot requests failed | 5565 ms, none failed |

   - **Why it is minor:** the new version is slower for bystanders but no longer returns errors, and "Speed under load" is already a known gap. Correct the sentence.

2. **AC-1 says more than the app does or the test checks.** (`change.md`, AC-1; `parity/parity.test.mjs`, `Ingest.rejects_nulls_and_wrong_types_without_storing_anything`)
   - AC-1 says a position with "a null … field" gets 400. An explicit `null` in `speedKmh`, `heading` or `recordedAt` gets 202 from both legacy and .NET, which is right.
   - The criterion should say "a null required field". No test sends those three explicit nulls, so an app that rejected them would pass the suite.

3. **The list of unfixed findings is incomplete.** change.md says minor findings with no fix here "are listed as known gaps in `docs/parity.md`". Several M2 findings are not there and were not fixed:
   - **M2 minor 1, second half: the rollback trap.** I set `@ApplicationException(rollback = false)` again and the suite still passed 47 of 47 in all 3 runs. `docs/architecture.md` names this as a migration trap, so it matters most for M3.
   - **M2 minor 6: log noise.** A preflight from a disallowed origin still logs a SEVERE "Unexpected error", once per suite run.
   - **M2 minors 7 and 8:** the README's "stop and forget the data" for `docker compose down`, and no gate for the web tests. Both are unchanged.

4. **Stale or inaccurate text.**
   - `backlog/README.md` still says "Independent review pending" for M1 and M2, while `backlog/M2-legacy-app.md` now links the finished review.
   - The comment on `DeviceService.lock` says everything that changes a device or its positions "starts here". Ingest does not: `PositionService.lockInOrder` has its own copy of the locking query. Someone changing one could miss the other.

5. **The committed review reports contain local paths.** `docs/reviews/M1-review-1.md` and `M2-review-1.md` include `C:/Users/dev/AppData/Local/Temp/...`. That puts a Windows user name in a repo meant to be shown. The reproduction scripts they point to are in a temp folder, so other readers can't run them.

## What held up

- **Parity on legacy:** 47 of 47, three runs in a row, on the container build.
- **Parity on .NET:** 47 of 47, six runs in a row, so I saw no flakiness there.
- **The 8 breaks from the M1 review:** I reran all of them against the new suite. All 8 are caught, by the tests you would expect.
- **The `Parallel` tests can fail.** I built broken versions of legacy and ran the suite 3 times on each, except main's legacy code, which I ran once:

  | Break | Caught by |
  |---|---|
  | Locks taken in request order | `batches_naming_devices_in_any_order_all_succeed`, 3 of 3 |
  | Shared lock in ingest | `batches_keep_only_the_last_200_positions`, 3 of 3 |
  | No lock in ingest | the last-200 test, 3 of 3; the delete-while-reporting test, 2 of 3 |
  | No lock in delete | both delete tests, 3 of 3 |
  | No lock in update | `a_lost_race_with_a_delete_is_not_a_server_error`, 3 of 3 |
  | Legacy code from main | all four `Parallel` tests, as the commit message says |

- **The M2 reviewer's race script on the fixed app:** no 500s. Exactly 200 rows were kept in 10 of 10 rounds. Opposite-order batches gave 180 of 180 OK. DELETE during ingest gave 60 of 60 204s.
- **Races the suite does not cover, no 500s:**
  - Two devices swapping IMEIs: both get 409, the same as .NET.
  - Single-position ingest during a delete: 202 or 404.
  - Reads during a delete.
  - Delete and create with the same IMEI. Legacy usually answers 409 to the create and .NET answered 201 every time. Either is a valid order for simultaneous requests.
- **Known gaps in `docs/parity.md`:** I checked each new line on both apps, except the `1500` style dates beyond the `0001-01-01` example. All were accurate.
- **Loosened assertions:** comparing `createdAt` as an instant matches the documented rule and answers M1 minor 8. The other fields are still compared exactly.
- **Scope and data:** no protected file changed, and the diff matches change.md. Test and code commits are separate. I saw no secrets, real IMEIs or real device data.
- **Harness tests:** 90 of 90.

**Not checked:** WebLogic, the Mac, and the web app in a browser. I did not run `gates.mjs`, as instructed.

## State left behind

- The clone is still at 59a2ca1, and `git status` is clean, including ignored files.
- The `gps` containers, network and volumes are removed, along with my broken images. Nothing is listening on 7001, 5173 or 5099. The `gps-legacy` image remains.
- `../marcelo-gps-demo` has no tracked changes. I built it, so its ignored `bin/` and `obj/` folders, which already existed, were refreshed.
- My scripts are in `C:/Users/dev/AppData/Local/Temp/claude/s/047086609984/scratchpad/reviews/m2bwork`. With the stack up on 7001:
  - `hot.mjs` reproduces minor 1.
  - `nulls.mjs` reproduces minor 2. It also needs the .NET app on 5099.
  - `probe.mjs` runs the extra races and the known gaps.
