blocker 0 · major 0 · minor 3

Lens: security, run M3b-jakarta. There are no earlier `review-*.md` files in this run, so no fixes to re-check. On the security lens I found no reason to block the merge. The three minors are missing or stale lines in `docs/differences.md`.

I started no containers and wrote no files. I sent requests to the legacy (:7001) and modern (:8080) apps that were already running, and used read-only `docker exec` and `docker logs`. None of my requests stores data.

## Minor

**1. JSON nesting: entry 2 in `docs/differences.md` is now wrong.**
- Parsson 1.1.9 rejects 1,000 levels or more with a plain `RuntimeException`, not a `JsonException`. The catch in `modern/src/main/java/com/example/gps/web/JsonBody.java` misses it, so the client gets a 500.
- I sent `{"deviceId":"<unknown>","x":[[…]]}` to `/api/ingest/positions`:

| Total levels | Legacy | Modern |
|---|---|---|
| 999 | 404 | 404 |
| 1,000 | 404 | 500 |
| 1,501 to 20,001 | 500, HTML | 500, problem+json |

- Entry 2 still promises "400 with a normal error at 2,000". The 500 body is generic and leaks nothing.
- Replacement for entry 2: `JSON nested 1,000 levels deep or more | Accepted until the stack runs out (somewhere between 1,000 and 1,500 levels in our test), then 500 with an HTML page | Always 500 with a normal JSON error | The new JSON parser has a fixed limit of 1,000. No real client sends this`

**2. Very long numbers: not listed.**
- Parsson refuses to convert a number longer than 1,100 characters and throws `UnsupportedOperationException`, which becomes a 500. This also happens when the number is in a field the app ignores.
- `"lat":0.` followed by 1,098 digits gives 404 on both apps (unknown device). With 1,099 digits, legacy gives 404 and modern gives 500. A 3,000-digit number in an unknown field also gives 404 and 500.
- Line to add: `A JSON number longer than 1,100 characters, in any field | Read as a number | 500 with a normal JSON error | The new JSON parser limits the length. No real client sends this`

Minors 1 and 2 share a cause: parser limits that don't arrive as `JsonException`. They could be one line. Each such request also logs a full stack trace at SEVERE, but legacy already does that for other bad input.

**3. Plain `OPTIONS` requests: not listed.**
- `OPTIONS` on `/health`, `/api/devices` and `/api/ingest/positions` gives 500 on legacy. Modern gives 200 with an `Allow` header and the method list as text.
- A preflight from an origin that isn't allowed changes the same way, 500 to 200. It still has no `Access-Control-Allow-Origin`, so the browser still blocks it. This isn't a CORS hole.
- A preflight from `http://localhost:5173` is 204 on both.
- Line to add: `OPTIONS without an allowed web origin | 500 | 200 with an Allow header | The new JAX-RS version answers OPTIONS itself. Browsers still block other origins`

## Checked and held up

- **Server download:** the SHA-256 pinned in `modern/Dockerfile` equals the digest GitHub publishes for `wildfly-42.0.1.Final.zip`. It is the standard build, not Preview.
- **Known vulnerabilities:** I queried OSV for the 752 Maven artifacts identified in the running image, plus the main ones by name. Jars without Maven metadata, other than those I named, were not covered. Three libraries were flagged:
  - `undertow-core` 2.4.4.Final, CVE-2026-3260, moderate. OSV lists no fixed version. It needs an app that reads request parameters on a multipart GET. This app never calls `getParameter*` and has no form endpoint. I judged that by reading the app code, not by attempting an exploit.
  - `postgresql` 42.2.30, CVE-2022-26520 and CVE-2026-42198. The version is unchanged and out of scope. Exploiting them needs control of the JDBC URL or a malicious database server, and clients control neither.
  - `commons-io` 2.11.0, CVE-2024-47554. Known and documented. The app still only calls `IOUtils.toString`.
- **Error messages:** malformed JSON, media types, charsets, percent-encoding, `limit`, exponents, path traversal and `/WEB-INF/web.xml` returned no stack trace, class name, version or `Server` header. Except for the differences above and entry 4, status and body matched legacy.
- **Body size:** an 11 MB body is cut off by both servers, so the 10 MB limit survived the move.
- **Container:** it runs as `wildfly` (uid 999), and `bin` and `modules` belong to root. The management port listens on 127.0.0.1 only. HTTPS on 8443 listens inside the container but isn't published. Compose publishes 8080 on 127.0.0.1 only.
- **Java diff:** apart from imports, no line of Java under `modern/src/main/java` changed. Validation, the CORS list, parameterised queries and `@ApplicationException(rollback = true)` are intact.
- **Descriptors:** `persistence.xml`, `web.xml` and `beans.xml` changed only in namespace and version. The CORS filter still applies to `/*`.
- **WAR contents:** `commons-io` is the only bundled library. The API jars the recipe had added are gone.
- **Secrets and personal data:** none added in the diff. Both apps log a duplicate IMEI through Hibernate, so that isn't new.

One observation for the behaviour lens, not a finding: the modern log shows a `25P02` ("current transaction is aborted") right after a duplicate-IMEI error. I didn't see one in the last few legacy duplicate-IMEI log lines I looked at. I didn't trace it.
