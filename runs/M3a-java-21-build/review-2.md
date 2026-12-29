blocker 1 · major 0 · minor 2

Run M3a-java-21-build, reviewed at 0d2f175 against main. File paths are under `C:/Users/dev/AppData/Local/Temp/claude/s/047086609984/scratchpad/reviews/M3a/marcelo-java-modernization`. Probe scripts are in `C:/Users/dev/AppData/Local/Temp/claude/s/047086609984/scratchpad/reviews/m3awork2`.

## Blocker

**B1. The record of approved differences contains a false statement and misses a status-code difference. The fix for the first review's B1 is therefore incomplete.**

This breaks constitution rule 1: a difference is allowed only if it is listed and approved. `docs/differences.md` itself says "If it isn't here, it's a bug."

**(a) Entry 1 says "Latin and Cyrillic are the same on both". They are not.**
- **Where:** `docs/differences.md`, entry 1. The code is `modern/src/main/java/com/example/gps/service/PositionService.java`, `latest()`, `compareToIgnoreCase`. The human approved the entry with that sentence in it.
- **Reproduced on both running apps** (`node .../m3awork2/order2.mjs`), reading `/api/positions/latest`:

| Names | Legacy order | Modern order |
|---|---|---|
| Cyrillic U+0528 `Ԩ 1`, U+0529 `ԩ 0` | `Ԩ 1`, `ԩ 0` | `ԩ 0`, `Ԩ 1` |
| Cyrillic U+A698, U+A699 | `Ꚙ 1`, `ꚙ 0` | `ꚙ 0`, `Ꚙ 1` |
| Latin U+026A, U+A7AE | `ɪ 1`, `Ɪ 0` | `Ɪ 0`, `ɪ 1` |
| Latin U+A796, U+A797 | `Ꞗ 1`, `ꞗ 0` | `ꞗ 0`, `Ꞗ 1` |
| Greek U+037F, U+03F3 | `Ϳ 1`, `ϳ 0` | `ϳ 0`, `Ϳ 1` |

- **Extent:** I compared every code point with its upper and lower case on JDK 8 and JDK 21 (`p/P.java`). Of the directed pairs that match only on 21, 60 are Latin, 21 Cyrillic and 2 Greek. The rest are in Georgian, Cherokee, Deseret, Osage, Adlam and other scripts. The everyday pairs `B`/`b` and `Д`/`д` sort the same on both apps.
- **What is true:** common Latin and Cyrillic letters are the same; rare extended ones are not.

**(b) Numbers with an exponent just above 2147483647 get a different status. This isn't listed anywhere.**
- **Where:** `modern/src/main/java/com/example/gps/web/JsonBody.java`, `read` and `number`. The code is the same as legacy. The cause is probably a change in the JDK's `BigDecimal` exponent parsing, which I inferred and did not trace.
- **Reproduced** with `node .../m3awork2/exp.mjs`, `POST /api/ingest/positions`, registered device:

| Value of `lat` | Legacy | Modern |
|---|---|---|
| `1e2147483648` | 500 | 400 "lat must be between -90 and 90." |
| `1.5e2147483649` | 500 | 400, same message |
| `0e2147483648` | 500 | **202, stored as 0** |

- `speedKmh` behaves the same way. 24 of 390 cases differed. Much larger exponents such as `1e99999999999` still give 500 on both.
- Entry 3 covers only the text of numbers, not the status. `docs/parity.md` lists only `1e99999999999`.

**Weight:** it is a blocker only because the severity scale makes any broken constitution rule one. Real impact is close to nil, and modern behaves better in both cases. Correcting entry 1 and adding an entry for (b), with human approval, would satisfy the rule. No code change is needed.

## Minor

**m1. `runs/M3a-java-21-build/change.md` has the same gap.** Its "Behaviour differences" section says there are three and describes the first as "some rare scripts". It needs the same correction as B1.

**m2. The approval of the three differences isn't in the run's record.** `state.json` has one human entry, for the plan. The differences are marked "Marcelo, 29 Dec 2026" only in a commit that has a Claude co-author line. I can't tell from the repository whether the human approved them; the coordinator should confirm it.

## Earlier findings rechecked
- **B1 (name order):** now recorded, but wrongly. See above.
- **m1 (nesting depth):** entry 2 is accurate. At 2,000 levels legacy gave 500 HTML and modern 400. At 3,000 and above both gave 500.
- **m2 (number text):** entry 3 is accurate. `1e23` reads `9.999999999999999E+22` on legacy and `1.0E+23` on modern. 1.84 million random doubles between 0 and 1e9, including very small ones, printed identically on both JDKs, so ordinary coordinates and speeds aren't affected.
- **".NET gives the same result as Java 21" (entry 1):** `StringComparer.OrdinalIgnoreCase` on .NET 10 treats Georgian, Cherokee, Deseret and four of the five pairs above as equal (U+A698 not tried). I did not confirm that the reference app uses that comparer.

## What held up
- **AC-1:** compiling with release 17 fails `JavaVersionTest` (expected 65, was 61). The container runs Java 21.0.13.1.
- **AC-2:** 47 of 47 on modern and 47 of 47 on legacy, run directly, none skipped. `legacy/` and `parity/` have the same git trees as main.
- **AC-3 and AC-4:** re-running `RecordTimestamps` on JDK 8 reproduces `timestamps-java8.tsv` exactly. Replacing the parser with `java.time` fails both tests.
- **Copy commit:** in 5445f08, `modern/` is the same git tree as `legacy/`. The hand edits are in the next commit.
- **Scope:** the difference between `legacy/` and `modern/` is the Dockerfile, the POM, `JsonBody` and the tests. I found nothing unrelated.
- **Harness tests:** 90 pass.
- **Secrets and personal data:** none seen in the product changes. The `gps`/`gps` password is the local demo one, and the modern database port isn't published.

**Not checked:** `scripts/gates.mjs` (as instructed), WebLogic, the Mac and ARM64, the web map, and a dedicated concurrency stress of the shared `DatatypeFactory`. The `Parallel` tests pass.

## State left behind
- The clone is at 0d2f175 and `git status` is clean, including ignored files. I deleted the `parity/junit-reports` folder that my runs created.
- The `gps` containers, network and volumes are removed. The volume count is 47, as at the start.
- `gps-legacy:latest` and `gps-modern:latest` existed before; I rebuilt them from this commit. Building my two mutated copies may have left build cache.
- My probes and mutated copies remain in `m3awork2`, outside the clone. The two `.mjs` probes need both apps running.
