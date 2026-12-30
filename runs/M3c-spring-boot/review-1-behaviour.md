blocker 0 · major 0 · minor 6

Lens: behaviour. I tested HEAD (f6f3e46) in an isolated copy with its own compose project, ports and databases. No behaviour reason found to block the merge.

## Minor

**1. `docs/differences.md` is not updated, and entries 7 and 8 no longer describe the app.** The branch changes nothing under `docs/`. `change.md` plans the edits for the merge, so this only blocks if it is forgotten. Text that matches what I measured:
- Entry 7, Modern: `200 with an Allow header and no body; other origins are still refused`. For a preflight from another origin (`http://evil.example`, `null`), `Allow` is a generic list that includes PATCH: `GET, HEAD, PATCH, POST, PUT, DELETE, OPTIONS`. No `Access-Control-Allow-Origin` is sent, so browsers still refuse.
- Entry 8, Modern: `413 with a normal error`. Why: `Tomcat has no such limit for JSON, so the app sets it`.

**2. Request line plus headers over about 8 KB are refused.** This is the unlisted difference most likely to reach a real client, for example one behind a proxy that adds large cookies.
- `GET /health` with a 9,000-byte cookie: legacy 200, modern 400 with an HTML page. Legacy still answered 200 at 60,000 bytes. 7,000 bytes works on both.
- A 9,000-character query string gives the same result.
- Nothing in the web map or simulator sends this. Either set `server.max-http-request-header-size` in `modern/src/main/resources/application.yml`, or add this line:
  `| 9 | Request line and headers over 8 KB | Accepted (tried up to 60 KB) | 400 with an HTML page | Tomcat's default limit. The web map and simulator send far less |`

**3. Tomcat judges unusual URLs and methods itself.** One cause, one line:
  `| 10 | URLs with characters Tomcat rejects or reads differently, and TRACE | [ ] in a query: 200. A lone % in a query: 400. %2F or %2e%2e in the path: 404. %zz or { } in the path, and TRACE: error with no body | [ ] in a query: 400. A lone %: 200. %2F or %2e%2e: 400. The others keep their status. Tomcat's own errors have an HTML body and no Vary or CORS headers | The new server checks URLs before the app sees them. No real client sends this |`

Measured examples: `/api/devices/{id}?x[]=1` is 200 on legacy and 400 on modern. `/api/devices/{id}?x=%` is 400 on legacy and 200 on modern.

**4. Small header and content-negotiation differences.** One line:
  `| 11 | Unusual Accept and Content-Type values, and the Allow header | Unreadable Accept: 400 with HTML. Unreadable Content-Type: 400 with HTML. "application/json ;charset=..." (space before the semicolon) and "*/json": 415. Allow on a 405 includes HEAD and OPTIONS | Unreadable Accept: 406 with no body. Unreadable Content-Type: 400 with a normal error. Those two Content-Types: read as JSON or 400. Allow on a 405 omits HEAD and OPTIONS | Spring parses these headers. No real client sends them |`

Also seen, same cause:
- A 406 now carries an `Accept` header.
- `Accept: application/json;charset=utf-8` is echoed in the response `Content-Type`.
- Two `Content-Type` headers give a different 400 detail.

**5. The two fixes in commit 8df8f21 have no test.** Both work today, but someone could remove them and the unit tests would stay green. I undid each one in a copy and `mvn package` passed both times:
- `JsonBody.java`, `contentType.split(";", 2)[0]`: replaced with `contentType`.
- `DeviceResource.java`, `catch (IllegalStateException e)` in `trail`: made to catch something else.

I ran only the unit tests on these two mutants, not parity. The parity test `json_content_type_may_name_a_charset` may cover part of the first. No acceptance criterion names either fix.

**6. A comment in `application.yml` line 16 is wrong.** It says that without `add-mappings: false`, PUT with a malformed id answers 405. I ran the image with mappings on, and GET, PUT, DELETE and POST to `/api/devices/x` all still answered 404. The unit tests also pass with it set to `true`. The setting is harmless; only the reason given is false. `change.md` (T2) repeats it.

## What held up

**Parity:** 47 of 47, twice, on my own build of HEAD.

**The new tests catch broken code.** I broke 15 things, one at a time, and ran the unit tests:

| Result | Mutants |
|---|---|
| Caught (10) | rollback rule removed (AC-3, AC-4), IMEI conflict not recognised, `flush` removed from update, multipart enabled, `/error` page restored, trailing-slash filter disabled, limit off by one byte, limit counted in characters, exception message leaked, `Allow` dropped |
| Survived (5) | the two in finding 5; `add-mappings` (finding 6, no visible effect); CORS origin check disabled (the parity `Cors.*` tests are meant to cover it; I didn't run them on this mutant); the log call in `ErrorAdvice` removed (AC-8 doesn't require it, but nothing would notice if 500s stopped being logged) |

**Locks (AC-5):** with the pessimistic locks removed from both services, three `Parallel` tests failed in both of two runs. The service diff leaves lock order, queries and `isDuplicateImei` unchanged.

**Paired comparison:** 427 request pairs with the M3b script, 288 identical. I read the 139 that differed. They are listed entries, findings 1 to 4, or noise from the script (port in `Location`, server-set timestamps, `Connection: close`). Dates before 1582, leap seconds, offsets, number formats, accents and emoji, and trailing data after the JSON all match.

**`Location`:** same as legacy with a default port and with `X-Forwarded-*` headers, which both ignore.

**Large bodies:** 11, 13, 30 and 100 MB got a readable 413 every time (3 tries each, Node client on localhost). The connection reset that `change.md` feared did not happen.

**Load and outages:**
- 1,000 simultaneous posts to one device: all 202 on both, about 3.8 s and 3.9 s.
- IMEI race, 40 rounds of 3: always one 201 and two 409.
- Database down: `/health` stays 200 and the API answers 500 after about 10 s, on both. Both recover without a restart.
- Started with no database: modern exits with code 1, while legacy stays up and answers 404 even after the database returns. Modern is easier to operate here, but it needs a restart policy, which `compose.yml` doesn't have.

## Notes
- No `review-*.md` existed when I started, so there were no earlier fixes to check. `review-1-security.md` appeared while I worked; I didn't read it.
- The guard hook blocked four of my commands. Two were writes to the scratchpad that it couldn't resolve as outside the repo (a `$S` variable and a relative path), so I reran them with full absolute paths. The other two were misread text (`2>&1` and a `sed` expression), which I dropped. All my writes went to `C:\Users\dev\AppData\Local\Temp\claude\s\723100436594\scratchpad\revb`.
- I removed my containers, databases, images and Maven volume. I didn't touch the shared `gps` stack or the repo. The probe scripts (`diff.mjs`, `p2.mjs`, `p3.mjs`, `load.mjs`, `one.mjs`, `mut.sh`) are still in that folder and expect legacy on 17001 and modern on 18080.
