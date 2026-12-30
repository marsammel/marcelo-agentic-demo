blocker 0 · major 0 · minor 0

Lens: security, change M3d-commons-io-clients against main. I found no reason in this lens to refuse the merge. There are no earlier `review-*.md` files for this run, so there were no earlier fixes to check.

**Checked and held up**

*Dependency*
- The running modern container packages `BOOT-INF/lib/commons-io-2.22.0.jar`. No second commons-io jar showed up in the archive listing.
- Maven Central lists 2.22.0 as the current release. OSV returns no advisories for it. For 2.11.0 it returns CVE-2024-47554, fixed in 2.14.0, which matches the change's claim.
- Main code uses only `IOUtils.toByteArray` and `BoundedInputStream` (`C:\Users\dev\Documents\GitHub\marcelo-java-modernization\modern\src\main\java\com\example\gps\web\JsonBody.java`). It never reached the flawed `XmlStreamReader`.
- By reading, `DependencyTest` checks the version of the jar the classes load from, and fails on duplicate copies. I did not run it against 2.11.0.

*Body limit after the upgrade* (live on :8080, `POST /api/devices`, each size sent with Content-Length and chunked)
- 10,485,760 bytes is read and reaches validation. I used `{}` plus padding, so the answer was 400 "Name is required", and nothing was stored.
- 10,485,761 and 52,428,800 bytes both answer 413, with a generic error that reveals no internals.
- `WebContractTest.bodies_over_10_mb_are_413` covers the 201/200/202 answers at the exact limit, and that no service is called above it. I read this test and did not run it.

*CORS* (live on both apps)
- For GET, only `http://localhost:5173` gets `Access-Control-Allow-Origin`. `http://evil.test`, `http://localhost:5173.evil.test` and `null` do not.
- PUT and DELETE preflights are allowed for the map's origin. `http://evil.test` gets no CORS headers. Its status is 500 on legacy and 200 on modern, and this change doesn't touch CORS code. `docs/differences.md` entry 7 already covers `OPTIONS`.

*Map*
- `chooseApi` only compares `app` with the constant `modern`. No value from the URL reaches `fetch` or the page, so a link can't redirect the map to another server or inject markup.
- The legend shows a build-time address, which React escapes. The served bundle contains only the two localhost API addresses.
- `npm audit --omit=dev` in `web/` reports 0 vulnerabilities.

*Compose and data*
- Published ports are still bound to 127.0.0.1, and the databases are not published. Modern runs as the non-root user `gps`. The simulator mount is still read-only.
- I found no secrets, IMEIs or personal data in the added lines, by a pattern search plus reading the diff outside `runs/`, `change.md`, `hand-checks.md` and `state.json`. I did not read the three scout reports in full.

**Not checked**
- H-2 and H-3 are the orchestrator's recorded output. I did not repeat them.
- H-4 is still open for the human.
- I did not scan modern's other Java dependencies, which this change doesn't touch.

**How I worked**
- The guard blocked two of my commands. One would have written test bodies to my scratchpad, and the other contained `2>&1`. I reran the checks without writing files, piping the bodies from memory. I dropped the jar copy and listed the jar inside the container with a read-only `docker exec`.
- I did not stop, reset or rebuild the stack. My requests stored nothing, and the working tree is clean.
