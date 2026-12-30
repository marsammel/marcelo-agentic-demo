blocker 0 · major 0 · minor 3

No lens was given, so I covered both behaviour and security. I built HEAD (6d56a66) outside the repo and ran it next to the legacy image, on separate ports and databases. I found no reason to block the merge.

## Round 1 fixes

| Round 1 finding | Now | How I checked |
|---|---|---|
| **Major:** form-encoded PUT, PATCH and DELETE skipped the size limit | Fixed | `a=%zz` gives 415 on PUT, 405 on PATCH and 404 on DELETE `/nothing`, all as legacy. Form PUTs of 1 to 60 MB get a readable 415, 4 tries per size. With the filter back on, two new tests fail |
| Two fixes had no test | Fixed | I undid each one in a copy. `an_unusable_charset_parameter_is_still_json` and `a_badly_encoded_limit_is_400` fail, as they should |
| Headers over 8 KB refused | Fixed up to 64 KB, but not tested (finding 2) | A 65,300-byte cookie gives 200 on both |
| Tomcat 11.0.27 advisory | Fixed | The log shows 11.0.29. OSV lists nothing for `tomcat-embed-core` 11.0.29 |
| Running user owned the jar | Fixed | The jar is `root:root`, mode 644. User `gps` gets "Permission denied" |
| Wrong comment on `add-mappings` | Fixed in `application.yml` | `change.md` (T2) still gives the old reason |
| `docs/differences.md` not updated | **Still open** (finding 1) | The branch changes nothing under `docs/` |

## Minor

**1. `docs/differences.md` still doesn't describe this app.** Its first line says anything not listed is a bug. Entry 8 is wrong (it says 413 with an HTML page, but the app sends a normal error), entry 7 is out of date, and the round 1 lines are missing. `change.md` leaves this for the merge, so the human needs the final text in the merge request:
- **Entries 7 and 8, and proposed lines 10 and 11:** use the text in `review-1-behaviour.md`, findings 1, 3 and 4. My comparison shows the same differences.
- **Proposed line 9:** the 8 KB text is obsolete. Use the line in finding 2.

**2. The new header limit has no test, and smaller differences remain.** The setting is in `C:\Users\dev\Documents\GitHub\marcelo-java-modernization\modern\src\main\resources\application.yml`, under `server:`.
- **No test:** all 18 unit tests pass with the limit set back to 8 KB. At 8 KB, a 9,000-byte cookie gives 400 again.
- **Size:** a 66,000-byte cookie is 200 on legacy and 400 on modern. Legacy still accepts 900,000 bytes and refuses 1,100,000. The comment "legacy accepted headers up to 60,000 bytes" is only what round 1 tried, not legacy's limit.
- **Count:** 150 and 190 extra headers are 200 on legacy and 400 on modern. 90 works on both, and 250 fails on both.

Line to add:
`| 9 | Request line and headers over 64 KB, or more than about 100 headers | Accepted up to about 1 MB and about 200 headers, then 400 with no body | 400 with an HTML page | Tomcat's limits, with the size raised to 64 KB. No real client sends this |`

**3. `Accept` with a charset changes the encoding of the answer.** Round 1 saw the charset echoed in `Content-Type`, but not that text can be lost.
- `GET /api/devices` with `Accept: application/json;charset=iso-8859-1` and a device named `Camión 🚚`: legacy ignores the charset and sends UTF-8. Modern sends ISO-8859-1, and the emoji becomes `?`.
- Stored data is not affected. The web map and simulator don't send this.

Add to proposed line 11:
- Legacy: `A charset in Accept is ignored; the answer is UTF-8`
- Modern: `The answer uses that charset, and characters it lacks become ?`

## What held up
- **Parity:** 47 of 47 on my own build. The branch changes nothing in `parity/` or `legacy/`.
- **Paired comparison:** the same 427 requests as round 1, again 288 identical and 139 different. I listed the differences by name and read a sample in full. Those were listed entries, round 1 findings, or noise such as ports and server-set times. The fixes added no new kind of difference.
- **Large bodies:** 1, 5, 20 and 60 MB on four routes, 4 tries each, always gave a readable answer. Statuses match legacy except 413 instead of 500 over 10 MB (entry 8).
- **IMEI race:** 40 rounds of 3 simultaneous creates gave one 201 and two 409 every time, on both apps.
- **Idle connections:** both apps close them after about 60 seconds.
- **By reading:** the service changes leave lock order, queries and `isDuplicateImei` alone. `SUPPORTS` stays where it was. Errors reveal no internal detail, CORS matches origins exactly, and ids are limited by a GUID pattern.

## Limits
- I didn't repeat round 1's lock-removal, database-outage or 1,000-request tests, because the fixes don't touch that code.
- I checked only `tomcat-embed-core` in OSV this time.
- The guard blocked three commands because it misread `2>&1`, a relative `cp` target and a `sed -i` expression as write targets. I reran the work with full scratchpad paths, and used environment variables for the two settings.
- I wrote nothing to the repo and didn't touch the shared `gps` stack. I removed my containers, network, volume and image. My scripts and mutant copies are in `C:\Users\dev\AppData\Local\Temp\claude\s\723100436594\scratchpad\rev2-round2`.
