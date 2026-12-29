blocker 0 · major 3 · minor 8

Reviewed 66f242d against 06fa621. The 38 tests do pass on the .NET app, and the 22 published breaks are caught. But I made 8 more realistic breaks, and the suite passed 38/38 on every one. None of the 8 is listed under "Known gaps" in docs/parity.md.

**How to reproduce majors 1 and 2 and minors 4 to 6:** from `C:/Users/dev/AppData/Local/Temp/claude/s/047086609984/scratchpad/reviews/m1work`, run `node mut.mjs "<part of the name>"`. The breaks are in `defs.mjs`. It edits a scratch copy of the .NET app, serves it on 5099, runs the unmodified suite, then sends probe requests that show the behaviour really changed.

## Major

**1. Ingest can accept invalid data and still pass.** `parity/parity.test.mjs:160-167` (`Ingest.rejects_malformed_bodies`)
The only wrong-typed fields tested are `deviceId:"zzz"` and `lat:"north"`. There is no test for a null number, an unreadable `recordedAt` or trailing text. Jackson's defaults, as I know them, are lenient on nulls into primitives, numeric dates and trailing tokens (I didn't run Jackson).

| Request | .NET reference | Broken copy | Suite |
|---|---|---|---|
| `lat: null` | 400 | 202, null read as 0 | 38/38 |
| `recordedAt: "yesterday"` or `1767225600000` | 400 | 202, date replaced by "now" | 38/38 |
| valid object followed by ` garbage` | 400 | 202 | 38/38 |

The first two store wrong positions on the map. Parity would call that "the same".
Run names: `null lat`, `unparseable`, `trailing`.

**2. The CORS test passes while the web app is broken.** `parity/parity.test.mjs:247-256`
- It only preflights POST. The web client also uses PUT and DELETE (`marcelo-gps-demo/src/frontend/gps-web/src/lib/api.ts:77-78`). With `.WithMethods("GET","POST")`, a DELETE preflight returns `GET,POST`, so a browser would block edit and delete. Suite: 38/38.
- It only checks the CORS header on a successful GET. With the header removed from responses of 400 and above, the suite is still 38/38. The browser then can't read the error `detail`, which docs/parity.md says is compared "because the web app shows `detail` to the user".

Run names: `CORS allows only`, `CORS header missing`.

**3. The new allow rule pre-approves any shell command.** `.claude/settings.json:9` with `scripts/parity.mjs:20`
`Bash(node scripts/parity.mjs --url *)` also matches `--start "<anything>"`, which runs with `shell: true`. The guard doesn't look inside that argument. Results from `decide()` in guard.mjs:
```
BLOCKED  aws s3 ls
BLOCKED  bash -c "aws s3 ls"
BLOCKED  cp x gates.json
allowed  node scripts/parity.mjs --url http://127.0.0.1:1 --start "aws s3 ls"
allowed  node scripts/parity.mjs --url http://127.0.0.1:1 --start "cp x gates.json"
```
I confirmed `--start` executes, using a harmless `echo` that wrote a marker file. By the same logic a push would get past the guard and the deny list; I didn't try one. This weakens the enforcement of constitution rules 2 and 5, and docs/harness.md:29 records the same kind of hole as a past defect. The guard does say it is "a seatbelt, not a sandbox", and `node --test *` was already allowed, but that needs a script file first. This is a one-line bypass with no prompt.

## Minor

4. **Validation order isn't tested.** An unknown device with `lat: 91` is 400 in .NET. With the device looked up first it is 404, and the suite passes 38/38. It would also change `errorKind` in batches. Run name: `device looked up`.
5. **Malformed id on PUT isn't tested** (`parity.test.mjs:101-105` covers GET, DELETE and the trail). Answering 400 instead of 404 passes 38/38. This is one of the traps in docs/architecture.md. Run name: `PUT malformed`.
6. **`application/json;charset=utf-8` isn't tested.** Rejecting it with 415 passes 38/38. Run name: `json;charset`.
7. **A timestamp with no offset isn't tested or listed as a gap.** .NET answers 202 to `2025-06-01T06:00:00`. From reading, it should take the server's local time zone, so the ports need a decision.
8. **The suite is stricter than its own rule** (by reading, not run). docs/parity.md says timestamp text and extra decimals may differ. `parity.test.mjs:32` and `:89` compare `createdAt` as text between the write response and the later GET. An app that returns nanoseconds on create and microseconds from its database would fail.
9. **The proof reads stronger than it is.** "Caught 22 of 22" is honest about the breaks being hand-picked, but "Known gaps" looks complete and isn't. Also, the deletion of positions in `Devices.delete_removes_the_device_and_its_positions` can't be observed over HTTP. parity-proof.md admits this; the test name doesn't.
10. **Scope (constitution rule 7).** The commit also contains `scripts/doctor.mjs`, `docs/mac-setup.md`, the M0 and M2 backlog items, a WebLogic version change and a schedule. None of it is the parity suite. The dates are personal planning in a repo meant to be shown. It is docs plus a read-only script, so I left it minor.
11. **Protected files changed with no recorded unlock.** Eight harness files, including `gates.json` (phase 1 to 2), `.claude/settings.json` and `scripts/checks.mjs`, were already protected at the base commit. Nothing in the commit says a human unlocked them. The commit author is the human's account, so it may be fine; the human should confirm. The original M1 criteria were also deleted from `backlog/M1-parity-suite.md` in the same commit.

## What held up
- The phase 2 gate command, run directly: 38 pass, exit 0, and port 5099 was free afterwards.
- `node scripts/mutants.mjs --no-write`: baseline passes, 22 of 22 caught, the one "not visible" row as documented, exit 0. The number of failing tests per break matches parity-proof.md.
- Harness tests: 90 of 90.
- `parity.mjs` exits 1 when the started app dies early. The harness tests cover its refusal to test a leftover process and its failure when no app answers.
- Error texts and limits in the suite match the .NET source.
- I saw no real IMEIs, secrets or device data in the diff. IMEIs are generated.
- By reading: the `until` gate change and the Node report-name change do what they say.

## State left behind
- Clone under review: still at 66f242d, `git status` clean, and the ignored `parity/junit-reports/` I created is removed.
- `../marcelo-gps-demo`: tracked files unchanged. It has ignored `bin/` and `obj/` folders, at least partly from the gate's `dotnet run`.
- My scratch folder `m1work` is still there so the reproductions can be rerun. No process of mine is listening on 5090-5099.
- `mutants.mjs` uses port 5098, and one `--start` check used 5096 as a URL with nothing listening. I didn't touch 7001, 5173 or the `gps` compose project.
