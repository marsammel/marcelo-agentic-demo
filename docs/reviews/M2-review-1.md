blocker 0 · major 3 · minor 9

Reviewed at 6e910b6. All paths are under `C:/Users/dev/AppData/Local/Temp/claude/s/047086609984/scratchpad/reviews/M2/marcelo-java-modernization`. The probe scripts are kept in `C:/Users/dev/AppData/Local/Temp/claude/s/047086609984/scratchpad/reviews/m2work`. "Race script" below means `node race.mjs` from there, with the stack up on port 7001.

The sequential behaviour is sound. All three majors are concurrency defects, which the parity suite cannot see. The legacy app is frozen as the reference from phase 4, so they should be settled before `legacy-baseline` is tagged. I did not run the .NET app, so the comparisons are with `docs/architecture.md` and the code's own comments.

## Major

**1. Concurrent batches that name the same devices in a different order deadlock, and a whole batch is lost with a 500.**
- **Where:** `legacy/src/main/java/com/example/gps/service/PositionService.java:42` and `:56-58`.
- **Why:** `touched` is a `LinkedHashSet` in request order, and `trimHistory` deletes rows device by device in that order. Batch [A,B] and batch [B,A] each hold rows the other needs. PostgreSQL kills one transaction, and nothing retries it. The valid positions in that batch are discarded, although the contract says a batch answers 200 with counts.
- **Reproduced:** race script, two devices with a full 200-position history, 6 parallel batches of 10, 30 rounds. Result: 50 answers of 200 and **130 of 500**. The server log shows `ERROR: deadlock detected`.
- **Limits:** it needs devices at the history cap and differing order. The same load on a single device gave 160 of 160 OK. The bundled simulator always sends the same order, so it does not trigger this alone.

**2. Deleting a device fails with 500 when anything else touches it at the same moment.**
- **Where:** `legacy/src/main/java/com/example/gps/service/DeviceService.java:58-62`, and `update` at `:50-56`.
- **Why:** `delete` reads the device without a lock, deletes its positions, then removes the device. The shared lock in `PositionService.find` (`:93-97`) is commented "so the device cannot be deleted while its positions are being stored", but `delete` takes no matching lock first. An ingest can deadlock with it. By reading, an ingest that commits between the two deletes would also break the foreign key. Losing a race to another delete or update raises `OptimisticLockException`, which becomes a 500 and not the contract's 404.
- **Reproduced:** race script, 60 rounds each:
  - DELETE during ingest: 50 answers of 204 and **10 of 500**. The device still existed after all 10 failures.
  - Two simultaneous DELETEs: **60 of 60** pairs were 204 and 500.
  - PUT with DELETE: PUT answered 500 in **9 of 60**.
  - With only the bundled simulator running (`ui.mjs`): 1 of 150 deletes answered 500. So it can happen in the live demo, but rarely.

**3. "Only the last 200 positions per device are kept" is false under parallel ingest, and `/api/positions/latest` then returns wrong data.**
- **Where:** `PositionService.java:93-117`.
- **Why:** the device lock is shared (`PESSIMISTIC_READ`), so parallel transactions trim without seeing each other's uncommitted rows. Each one trims too little.
- **Reproduced:**
  - Race script: four parallel batches of 100 on a device already at 200 left 300 to 500 rows in **10 of 10** rounds (500, 500, 400, ...). Expected 200.
  - `latest.mjs`: `latest` returned a position no longer in the last 200 in **18 of 20** rounds. That is the rule `Trail.latest_forgets_positions_that_left_the_history` protects in sequence.
- **Limits:** the excess stays until the device's next ingest, which trims it.
- **Why the suite misses it:** `Ingest.parallel_batches_lose_nothing` stores only 100 positions, so trimming never runs.

All three come from the locking and its order. An exclusive device lock, taken in a fixed order by ingest, update and delete, is the direction I would check first. I have not tested it.

## Minor

1. **No test covers the locking or rollback code.** I removed `setLockMode(PESSIMISTIC_READ)` in one build and set `@ApplicationException(rollback = false)` in another. Parity stayed 38 of 38 both times. `docs/architecture.md` lists that rollback as a migration trap, so M3 could lose it with no gate noticing.
2. **Some JSON gives a 500 where a 400 is expected:**
   - Nesting 5,000 deep on `/api/devices`, or 200,000 deep on ingest, causes a `StackOverflowError`. `UnexpectedErrorMapper` maps only `Exception`, so the client gets an HTML page and not problem+json. No stack trace reached the client.
   - `"lat":1e99999999999` causes an uncaught `NumberFormatException` (`JsonBody.java:65`).
   - A name containing `\u0000` is rejected by PostgreSQL.
3. **Old dates change when stored and read back.** `recordedAt` `0001-01-01T00:00:00Z` comes back as `0001-01-03`, and `1500-03-01` as `1500-02-20`. `DatatypeConverter` and `SimpleDateFormat` appear to use different calendars before 1582. The first value is .NET's default date, so an unset field could send it. Java 21 date classes would probably behave differently.
4. **A name that is only a non-breaking space is accepted (201).** `String.trim()` does not strip Unicode spaces. .NET's `Trim()` does, so the reference should reject it; I did not run it to confirm.
5. **`Accept: application/xml` or `text/html` gets an empty 406.** Spring or .NET may answer differently, and neither the suite nor the "Known gaps" list in `docs/parity.md` mentions it. Browsers normally send `*/*` as well, so the README link should work.
6. **A preflight from a disallowed origin logs a SEVERE "Unexpected error".** `DefaultOptionsMethodException` reaches `UnexpectedErrorMapper.java:21`. Any outside site can fill the log this way.
7. **`docker compose down` does not "forget the data" on disk.** `README.md` says it does. The next start is empty, but the anonymous PostgreSQL volume remained after `down`; it needs `down -v`.
8. **No gate runs the web tests, lint or build.** The 28 tests and lint pass today, but `gates.json` never calls them. The planned "legacy build and tests" gate also became "legacy build", and `legacy/` has no unit tests.
9. **Two results in `backlog/M2-legacy-app.md` have no test behind them:** surviving a restart, and twelve requests for one IMEI. Both are true today (see below), but nothing would catch a regression.

## What held up
- **Build and parity:** the images build from the clone, and the stack becomes healthy. Parity is 38 of 38 on WildFly 26.1.3 with Java 8 and PostgreSQL 16.
- **Compiler:** I compiled in the JDK 8 Maven image with `-Xlint:all` passed on the command line and saw no warnings. The pom does not turn warnings on itself.
- **IMEI race:** twelve simultaneous requests gave one 201 and eleven 409.
- **Restart:** devices were still there after restarting the `legacy` container. I did not restart the database container.
- **Simulator and web:** the simulator fed the legacy app through compose. The web page answers on 5173 and its bundle points to port 7001. I did not open the map in a browser or feed .NET alongside.
- **Input handling:** impossible dates, offsets beyond 14 hours, out-of-range or non-numeric limits, upper-case ids and trailing slashes all behaved sensibly.
- **Secrets and personal data:** I found only the local `gps`/`gps` database password, and that database is not published. Ports bind to 127.0.0.1.
- **Parity suite edits:** the two new "junk after JSON" cases only make the suite stricter.
- **Scope:** the web app, simulator and containers match the documented target layout. WebLogic is honestly described as not run.
- **Not checked:** the Mac, WebLogic, and the harness tests.

## State left behind
- `git status` is clean, as before. The `gps` containers, network and the leaked volume are removed, as are my test containers and mutant images. Ports 7001 and 5173 are free.
- `gps-legacy:latest` existed before and now points to my build of 6e910b6. I did not keep the old tag. `gps-web:latest` is also my build.
- The pulled `node:22-alpine` and `maven:3.9-eclipse-temurin-8` images remain.
