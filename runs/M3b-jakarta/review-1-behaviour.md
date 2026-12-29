blocker 0 · major 0 · minor 5

Lens: behaviour. I compared legacy (:7001) with modern (:8080) using about 430 paired requests. I also ran separate copies of both apps for the load, restart and rollback tests. Those copies are removed, and I changed nothing in the repo.

Minors 1 to 4 are client-visible and not in `docs/differences.md` yet. The plan says they wait for the merge, so the human needs to see them there. I rate them minor because only contrived requests show them.

## Minor

**1. Entry 2 in `docs/differences.md` is now wrong.**
- The new JSON parser (Parsson 1.1.9) stops at 1,000 levels and the app answers 500. The entry says modern gives 400 at 2,000 levels.
- `POST /api/devices` with `[` repeated 1,000, 1,500 or 2,000 times: legacy 400, modern 500.
- A valid position with an extra field nested that deep (999 levels inside the object is enough): legacy 202, modern 500.
- At 5,000 levels in an extra field, both give 500. Legacy sends HTML and modern sends problem+json.
- Cause: `JsonBody.read` catches `JsonException` and `NoSuchElementException`, and this error is neither, so it reaches `UnexpectedErrorMapper`. I inferred that from the code and the response, and did not capture the exception.
- Replacement for entry 2: `JSON nested about 1,000 levels deep or more | Normal answer (400, or 202 if the nested field is ignored) up to a depth that depends on the stack, from about 2,000; then 500 with an HTML page | 500 with a normal error from 1,000 levels | The new JSON parser has a fixed limit. No real client sends this`

**2. Numbers with more than 1,100 digits.**
- `"speedKmh":0.111…` with 1,100 decimals, or an ignored field holding an integer of 1,101 digits: legacy 202, modern 500. Numbers of 1,000 digits match.
- Line to add: `A number written with more than 1,100 digits | Accepted | 500 | Limit in the new JSON parser. No real client sends this`

**3. `OPTIONS` that is not a preflight from the web app.**
- A plain `OPTIONS`, or a preflight from another origin, on any existing route: legacy 500 with problem+json, modern 200 with an `Allow` header and a text body.
- Modern sends no `Access-Control-Allow-Origin`, so browsers still refuse the other origin.
- Line to add: `OPTIONS without an allowed Origin | 500 | 200 with an Allow header; other origins are still refused | The new server answers OPTIONS itself. Legacy's 500 was a defect`

**4. Bodies over 10 MB.**
- An 11 MB body sent with `Content-Length`: legacy 500 with problem+json, modern 413 with an HTML page and no `Vary` header. 9 MB matches.
- Line to add: `Body over 10 MB | 500 with a normal error | 413 with an HTML page | The new server reports the limit correctly. A full batch of 100 positions is far smaller`

**5. A duplicate IMEI on `PUT` logs a misleading second error (operators only).**
- Hibernate 7.4.13 sends the failed `UPDATE` twice in one flush. PostgreSQL answers the second with `25P02 current transaction is aborted`, and the log shows that after the real `23505`.
- It happened on all 41 duplicate `PUT`s I sent. It did not happen on `POST`.
- The client still gets the right 409, and the transaction rolls back. No action needed before the merge. It is worth knowing for M3c, where the 409 still depends on finding `UQ_DEVICE_IMEI` in the exception text.

## What held up

**The tests can fail.** On copies outside the repo, all 5 unit tests pass unchanged, and each break was caught:

| Break | Caught by |
|---|---|
| A `javax.persistence.lock.timeout` hint left in a string | `JakartaNamespaceTest` |
| The old namespace in `beans.xml` | `JakartaNamespaceTest` |
| Offsets ignored when reading timestamps | both `JsonBodyTest` tests |

- The tests use Parsson 1.1.9, the same version as the server.
- I did not rerun the parity suite. `state.json` records the gates as PASS.

**The recipe commit is what it claims.** I reran the exact command from the commit message on the previous commit. `src/main` and `pom.xml` came out identical to `02dcb81`. The new `<shared-cache-mode>NONE</shared-cache-mode>` in `persistence.xml` comes from the recipe, not from a hand edit. No entity is marked cacheable, so I expect no effect.

**Rollback still works.** I made a copy throw `ServiceException` after a successful flush. Neither the create nor the update was stored.

**Same answers on both apps:**
- Malformed, empty and trailing-junk bodies, and invalid UTF-8
- 18 content types and 11 `Accept` values
- Malformed ids and URLs, trailing slashes, `limit` variants, and the other HTTP methods
- NUL and control characters in names
- 16 timestamps, including the years 0001 and 1500, October 1582, `24:00:00` and extra decimals. Those accepted read back the same.
- Number text, apart from entry 3. `1e2147483648` still matches entry 4.
- Response headers, apart from the findings above and the port in `Location`

**Simultaneous requests:**
- 40 rounds of three creates with one new IMEI: always one 201 and two 409, on both apps.
- 40 rounds of two updates to one new IMEI: always one 200 and one 409, on both apps.
- 1,500 mixed requests, 300 at a time: all 200, with similar times (legacy 8.1 s, modern 7.8 s).
- Locks are now `FOR NO KEY UPDATE`, as the plan predicted. Ingest, update and delete all take that lock first, so they still exclude each other.

**Database restart.** Both apps recover on the first request. With the database stopped, both answer 500 with the normal error after 8 to 10 seconds.

**Ties on `recordedAt`.** The first report still wins on both.

## Leftover data
Both running apps hold a few devices I did not create (`nest 500`, `old dates`, `race a`, `Probe …`), probably from the implementer's comparison. They are harmless, but would show on the map in a demo.

The comparison script is `C:\Users\dev\AppData\Local\Temp\claude\s\723100436594\scratchpad\rv\diff.mjs`. Run it with `node` while both apps are up. It also reports some false differences: ports in `Location`, and default timestamps.
