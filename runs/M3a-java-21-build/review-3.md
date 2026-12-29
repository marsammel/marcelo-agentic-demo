blocker 1 · major 0 · minor 1

Run M3a-java-21-build, reviewed at 0f372c7 against main. Paths are under `C:/Users/dev/AppData/Local/Temp/claude/s/047086609984/scratchpad/reviews/M3a/marcelo-java-modernization`. My probe scripts are in `C:/Users/dev/AppData/Local/Temp/claude/s/047086609984/scratchpad/reviews/m3awork3`.

## Blocker

**B1. `?limit=` written in some non-Latin digits returns 400 on legacy and 200 on modern, and this isn't listed.**
- **Where:** `modern/src/main/java/com/example/gps/web/DeviceResource.java`, `trail()`, `Integer.parseInt(limit)`. The code is the same as legacy. The missing record is in `docs/differences.md`; `runs/M3a-java-21-build/change.md` ("The reviews found four") has the same gap.
- **Why it is wrong:** constitution rule 1 allows a difference only if it is listed and approved. `docs/differences.md` says "If it isn't here, it's a bug."
- **Cause:** `Character.digit` accepts 20 more characters on JDK 21 than on JDK 8, because its Unicode tables are newer. They are the Sinhala digits U+0DE6 to U+0DEF and the Myanmar digits U+A9F0 to U+A9F9. I compared every 16-bit character on both JDKs.
- **Reproduced** on both running apps, twice each (`node .../m3awork3/dig.mjs`; `live.mjs` shows the bodies):

| Request | Legacy | Modern |
|---|---|---|
| `/api/devices/{id}/positions?limit=` + U+0DEB (Sinhala 5) | 400 | 200 |
| the same with U+A9F5 (Myanmar 5) | 400 "limit must be a number." | 200, 5 positions |

- **Weight:** it is a blocker only because the severity scale makes any broken constitution rule one. Real impact is close to nil. Arabic-Indic and full-width digits are already accepted by both apps.
- **What would satisfy the rule:** an approved entry in `docs/differences.md`. A code change is not required.
- **Pattern to consider:** this is the third review in a row to find an unlisted JDK difference. Entry 1 and this one share a cause, the newer Unicode tables. One approved entry for that cause, naming both effects, would cover it better than a list of cases.

## Minor

**m1. Entry 2 gives a firmer number than I could reproduce.** It says legacy fails "from about 2,000 levels". In my run both apps answered 400 at 2,000 and 2,500, and 500 at 3,000 and above, twice at each depth. The entry does say the limit moves between runs, so it isn't false, but "about 2,000" is not a stable threshold.

## Earlier findings rechecked
- **Name order (entry 1):** now correct. My own comparison of every code point with its upper and lower case found exactly the listed scripts: ten named ones plus some Latin, Cyrillic and Greek letters. No pair matches on Java 8 but not on 21.
- **Large exponents (entry 4):** correct. 24 of 390 cases differ, all with exponents 2147483648 or 2147483649. From 4294967295 up, both apps give 500. Negative exponents behave the same on both.
- **Number text (entry 3):** correct for large values. The differences I found start around 1e16. 1.8 million short decimals (up to 180,000 with 0 to 9 decimal places) printed the same on both JDKs. In 600,000 values from 1e-30 to 1 I saw no difference, so I did not confirm the "very small" part.
- **Approval of the differences:** `state.json` now has an entry for it. It quotes the replies "tes" for entries 1 to 3 and "yes (continue, ...)" for the corrected entry 1 and entry 4. I can't check from here exactly which question each reply answered. The human should confirm that at the merge.
- **Not verified:** the statements about .NET in entries 1 and 4. I didn't run the .NET app.

## What held up
- **AC-1:** compiling with release 17 fails `JavaVersionTest` (expected 65, was 61).
- **AC-2:** 47 of 47 on modern and 47 of 47 on legacy, run directly, none skipped. `legacy/` and `parity/` are the same git trees as on main.
- **AC-3 and AC-4:**
  - Re-running `RecordTimestamps` on JDK 8 reproduces the TSV exactly.
  - Replacing the parser with `java.time` fails both tests.
  - Removing the `IllegalArgumentException` handling fails the AC-4 test.
- **Thread safety:** no earlier review had stressed the shared `DatatypeFactory`. With 32 threads and 6.4 million parses on JDK 21, there were no wrong results.
- **Number reading:** 1.5 million random decimals of up to 25 digits, some with exponents, gave the same double on both JDKs.
- **HTTP:** these matched on both apps:
  - response headers, including CORS
  - PATCH, OPTIONS and HEAD
  - very long fractions and numbers
  - offsets beyond 14 hours, and year 1 dates
- **Scope:** commit 5445f08 is the same git tree as `legacy/`. The hand edits are separate and match change.md: Dockerfile, POM, `JsonBody`, tests, compose, README and backlog.
- **Harness tests:** 90 of 90 pass.
- **Logs and secrets:** the modern server log shows no new kind of warning or error compared with legacy. I found no secrets or real identifiers. `gps`/`gps` is the local demo password.

**Not checked:** `scripts/gates.mjs` (as instructed), WebLogic, the Mac and ARM64, and the web map.

## State left behind
- The clone is at 0f372c7 and `git status` is clean before and after, including ignored files.
- The `gps` containers, network and volumes are removed. The volume count is 47 and the 8 unrelated stopped containers are still there, as at the start.
- I stopped two JDK containers that I had started myself.
- `gps-legacy:latest` and `gps-modern:latest` existed before; I rebuilt them from this commit. The three mutated builds may have left build cache.
- My probes and mutated copies remain in `m3awork3`, outside the clone. The `.mjs` probes need both apps running.
