blocker 0 · major 1 · minor 3

Lens: security. There are no earlier `review-*.md` files for this run.

## Major

**1. A form-encoded PUT, PATCH or DELETE skips the 10 MB limit and the error handling. One request can use up the heap.**

**Where:** `C:\Users\dev\Documents\GitHub\marcelo-java-modernization\modern\src\main\resources\application.yml`, lines 13-19. The setting that turns off Spring's form filter is missing. The limit it bypasses is in `modern\src\main\java\com\example\gps\web\JsonBody.java:63`.

**Why it is wrong:**
- Spring Boot registers `FormContentFilter` by default. For PUT, PATCH and DELETE with `application/x-www-form-urlencoded`, it reads the whole body into a string before any controller runs. It has no size limit and works on any URL, even unknown ones.
- `JsonBody` and `ErrorAdvice` never see that read. The app has no login, so anyone who can reach the port can do this.
- This is a regression. The architecture and `change.md` say the 10 MB limit WildFly gave was kept, and the `JsonBody` comment says "a larger body is never held in memory".
- Read strictly, it also breaks AC-7 (non-JSON is 415) and AC-8 (unexpected failures give the usual error). I rate it major, not blocker, because no normal client sends these requests.

**Reproduction, which I ran.** I copied `app.jar` out of the running `gps-modern` container and ran it outside the repo with `-Xmx256m` and no database. I started no container.

| Request (form content type unless noted) | Legacy :7001 | Modern |
|---|---|---|
| `PUT /api/devices/{guid}`, 20 MB | 415 after about 2 MB sent | 415 only after all 20 MB were read (local copy) |
| Same PUT, 20 MB, `application/json` | not run | 413 after about 12 MB sent (local copy) |
| `PUT /api/devices/{guid}`, 150 MB | not run | Connection reset; log shows `OutOfMemoryError: Java heap space` at `StreamUtils.copyToString` < `FormHttpMessageConverter.read` < `FormContentFilter` (local copy) |
| `PUT /nothing`, 150 MB | not run | Same `OutOfMemoryError` (local copy) |
| `PUT /api/devices/{guid}`, body `a=%zz` | 415, usual error | **500, Tomcat HTML page** (:8080 and local copy) |
| `DELETE /nothing`, body `a=%zz` | 404, no body | **500, Tomcat HTML page** (:8080 and local copy) |

- The quickest check against the running stack is:
  `curl -i -X PUT -H "Content-Type: application/x-www-form-urlencoded" -d "a=%zz" http://localhost:8080/api/devices/00000000-0000-0000-0000-000000000001`
- The local app still answered `/health` after the two memory errors, so I showed failed requests and an exhausted heap, not a permanent crash. An `OutOfMemoryError` can also hit other requests running at that moment.
- The container has no memory limit and its heap maximum is about 6 GB, so there it takes a larger body or several at once. I did not try that on the shared stack.

**What closes it:** I restarted the local copy with `spring.mvc.formcontent.filter.enabled=false`. The two `%zz` requests then gave 415 and 404, as legacy does. The 20 MB and 150 MB PUTs gave 415 after about 2 MB.

**Test gap:** `WebContractTest` sends no form-encoded body, so nothing notices this. A PUT with `a=%zz` expecting 415 would.

## Minor

**2. Tomcat answers some rejected requests itself, with an HTML page.** The pages show no version, stack trace or path. If no equivalent line is already proposed, add to `docs/differences.md`:

> | Requests the server rejects before the app: `%zz`, `%2F`, `%5C` or `%00` in the path, an invalid `Host`, and `TRACE` | No body: 400 for `%zz`, 404 for the other paths, 405 for `TRACE`. An invalid `Host` is 500 with a normal error | 400 with an HTML page; `TRACE` is 405 with an HTML page | Tomcat checks these itself. No real client sends them |

**3. Tomcat 11.0.27 has a published critical advisory that this app does not reach.** It is CVE-2026-118028 (GHSA-hjgg-fgrg-v37h), fixed in 11.0.29. The flaw is in `RewriteValve`, and nothing in `modern/` configures that valve. A scanner will still flag it. Either set `tomcat.version` to 11.0.29 or later, or record why it is accepted, as decision 7 does for commons-io.

**4. The running user owns the application jar.** `modern\Dockerfile` copies it with `--chown=gps`, so a compromised process could replace its own code for the next restart. The WildFly image did the same, so this is not a regression. Dropping `--chown` is enough, because the user only needs to read the file.

## Checked and held up
- **Dependencies:** I looked up 57 of the 70 shipped jars in OSV. Only Tomcat (above) and commons-io 2.11.0 came back. I did not query the other 13, mostly Jakarta API jars.
- **commons-io CVE-2024-47554:** still not reachable. The code uses only `IOUtils` and `BoundedInputStream`, never `XmlStreamReader`.
- **Error messages:** with the database unreachable, `/api/devices` gave the usual 500 and no detail. `/error` and `/actuator` are 404 with no body.
- **JSON size limit:** enforced in `JsonBody` for JSON bodies, and it reads at most one byte over.
- **CORS (read only):** exact origin match, no wildcard, no credentials. `text/plain; application/json` parses as `text/plain`, so it cannot get past the 415 check.
- **Injection (read only):** ids are limited by a GUID pattern and queries use bound parameters.
- **Exposure:** H2 is not in the shipped jar, there is no Actuator, the container runs as non-root, and the ports are bound to 127.0.0.1.
- **Secrets:** the `gps`/`gps` database default is unchanged from the WildFly configuration and is for the local demo only.
- **Logs:** a duplicate IMEI is written to the log by PostgreSQL's error detail. Legacy does the same, and the data is synthetic.

**Limits:** the image I tested was built about two minutes before the `8df8f21` commit. Its `application.yml` is identical to HEAD, but I did not compare its classes. I stopped both local processes I started and stored nothing in either app's database.
