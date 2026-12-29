blocker 1 · major 0 · minor 2

Run M3a-java-21-build, reviewed at 16f67fd against main (39c6432). Paths are under `C:/Users/dev/AppData/Local/Temp/claude/s/047086609984/scratchpad/reviews/M3a/marcelo-java-modernization`.

## Blocker

**B1. Java 21 changes the order of `/api/positions/latest` for some names, and nothing records it.**
- **Where:** `modern/src/main/java/com/example/gps/service/PositionService.java:98` (`compareToIgnoreCase`), `runs/M3a-java-21-build/change.md:42` ("Behaviour differences: None expected"), and `docs/differences.md` (empty table).
- **Why it is wrong:** Constitution rule 1 allows a difference only if it is listed in `docs/differences.md` with a reason and human approval. That file adds: "If it isn't here, it's a bug."
- **Cause (from my knowledge of the JDK, not traced):** newer JDKs carry newer Unicode case tables, and `compareToIgnoreCase` now handles supplementary characters.
- **Reproduction (run):** with both apps up, I created two devices per app, sent one position to each, and read `/api/positions/latest`.

| Names | Legacy order | Modern order |
|---|---|---|
| Georgian U+10D0 `ა 1`, U+1C90 `Ა 0` | `ა 1`, `Ა 0` | `Ა 0`, `ა 1` |
| Cherokee U+13A0 `Ꭰ 1`, U+AB70 `ꭰ 0` | `Ꭰ 1`, `ꭰ 0` | `ꭰ 0`, `Ꭰ 1` |
| Deseret U+10400 `𐐀 1`, U+10428 `𐐨 0` | `𐐀 1`, `𐐨 0` | `𐐨 0`, `𐐀 1` |

  Script: `node C:/Users/dev/AppData/Local/Temp/claude/s/047086609984/scratchpad/reviews/m3awork/probe/order.mjs`
- **Weight:** this is a blocker only because your severity scale makes any broken constitution rule one. User impact is close to nil. The Latin and Cyrillic pairs sort the same on both, and the modern order is arguably the more correct one. Recording it in `docs/differences.md` with human approval would satisfy the rule; no code change is needed. The parity suite cannot see it.

## Minor

**m1. Deeply nested JSON fails at a different depth.**
- A body of `[` × 2000 plus `]` × 2000, sent to `POST /api/ingest/positions`, gave 500 with an HTML page on legacy. Modern gave 400 problem+json. This happened in both runs.
- Depths 2500 and 3000 differed in only one of the two runs, so the limit moves with the stack state.
- `docs/parity.md` already lists the legacy 500 as a known gap, but not that the two Java apps now differ. The change.md claim "18 requests: same answers" (line 46) therefore doesn't hold at every depth. One line in the same record as B1 would cover it.
- Script: `probe/b.mjs`, same folder.

**m2. Very large or very small numbers are written differently, with the same value.**
- Speed 1e23 is `9.999999999999999E+22` on legacy and `1.0E+23` on modern. For random speeds up to 1e19, the text differed in 144 of 200.
- Every one of those 200 pairs parsed to the same double, so I read it as allowed by `docs/parity.md`. It only matters to a client that compares text or reads decimals exactly.
- 2,800 ordinary coordinates and speeds showed no text difference.

## What held up

**Acceptance criteria**
- **AC-1:** compiling with release 17 makes `JavaVersionTest` fail (expected 65, was 61). The class I checked in the deployed WAR is version 65, and the container runs Java 21.0.13.1.
- **AC-2:** I ran the suite directly against each port: 47 of 47 on modern and 47 of 47 on legacy, none skipped. `parity/`, `legacy/`, `scripts/`, `tests/`, `gates.json` and `.claude/` are unchanged from main.
- **AC-3 and AC-4:**
  - Re-running `RecordTimestamps` on JDK 8 reproduces `timestamps-java8.tsv` exactly.
  - Replacing the parser with `java.time` fails both tests. Dropping the milliseconds fails the AC-3 test.
  - 3,000 random timestamps sent to both running apps gave no difference in status, body or stored instant. 1,930 were accepted. They covered odd offsets, long decimals, 24:00, second 60, years 0 to 9999 and dates around 1582.

**Tests and build**
- A failing unit test fails the image build. The `reports` stage exports all three tests.
- The 90 harness tests pass.

**Scope and commits**
- Commit 5445f08 is an identical copy of `legacy/` (same git tree entries). The hand edits are in a separate commit.
- The diff contains only what change.md asks for, plus the README, backlog and run records.

**Migration risks**
- `DatatypeFactory.newDefaultInstance()` always uses the JDK's own parser, so WildFly's modules cannot swap it. I saw no thread-safety problem in the shared instance: the `Parallel` tests pass and the parser keeps no state between calls that I know of. I did not stress it separately.
- Locale and encoding settings match in both containers, and the app is started in UTC.
- These also matched on both apps: malformed bodies, unknown routes and methods, CORS, `Accept: application/xml`, IMEIs with non-ASCII digits, and names with NUL, lone surrogates or length limits.

**Security and data**
- I found no secrets or real identifiers in `modern/`. The `gps`/`gps` password is the local demo one, copied from legacy, and the modern database port is not published.
- commons-io 2.11.0 is still in the WAR, as change.md declares.

**Not checked:** `scripts/gates.mjs` (as instructed), WebLogic, the Mac and ARM64. There are no earlier `review-*.md` files for this run.

## State left behind
- The clone is at the same commit, and `git status` is clean before and after, including ignored files.
- I removed the `gps` containers, network and volumes. The machine's volume count is back to 47, as at the start.
- `gps-legacy:latest` and `gps-modern:latest` existed before. I rebuilt them from this commit and left them.
- My probes and mutated copies remain in `C:/Users/dev/AppData/Local/Temp/claude/s/047086609984/scratchpad/reviews/m3awork`, outside the clone. The modern app must be up to rerun them.
- One command of mine was denied because it contained `rm -rf` with shell variables. It never ran. The directories it would have cleared did not exist yet, so I dropped the removal and used new directories.
