# Scout: web layer (modern/, JAX-RS and WEB-INF) for M3c

Scope: `modern/src/main/java/com/example/gps/web/*`, `modern/src/main/webapp/WEB-INF/*`, `parity/` (read only), `docs/differences.md`, `docs/architecture.md:55-77`. Spring behaviour below is general framework knowledge, not verified in this repo.

## Facts

**Routes** (contract at `docs/architecture.md:57-65`)

| Route | Success | Errors | Code |
|---|---|---|---|
| GET `/health` | 200 `{"status":"ok"}` | none | `HealthResource.java:8-14` |
| GET `/api/devices` | 200 array, string built by hand | none | `DeviceResource.java:47-54` |
| POST `/api/devices` | 201, `Location: /api/devices/{id}` (relative), JSON body | 400, 409, 415 | `DeviceResource.java:62-68` |
| GET `/api/devices/{id}` | 200 | 404 | `DeviceResource.java:56-60` |
| PUT `/api/devices/{id}` | 200 | 400, 404, 409, 415 | `DeviceResource.java:70-76` |
| DELETE `/api/devices/{id}` | 204, no body | 404 | `DeviceResource.java:78-83` |
| GET `/api/devices/{id}/positions?limit=50` | 200 array | 400, 404 | `DeviceResource.java:85-100` |
| POST `/api/ingest/positions` | one object: 202, no body; array: 200 summary | 400, 404 (one object only), 415 | `PositionResource.java:45-59` |
| GET `/api/positions/latest` | 200 array | none | `PositionResource.java:61-69` |

**Ids.** The GUID regex is in the `@Path` (`DeviceResource.java:38,57,71,79,86`). A non-GUID matches no route, so the answer is a container 404 with no body (comment at `:37`). Ids are lower-cased before use (`DeviceResource.java:103`; `PositionResource.java:116,119`). The 404 `detail` therefore echoes the lower-cased id.

**Error body.** `HttpProblem.java:44-51`: `application/problem+json`, keys in this order: `type` ("about:blank"), `title`, `status`, `detail`.
- 400 "Validation", 404 "NotFound", 409 "Conflict" from `ServiceException.Kind` (`HttpProblem.java:18-29`).
- 415 "Unsupported Media Type", detail "Content-Type must be application/json." (`HttpProblem.java:35-38`).
- 500 "Internal Server Error", detail "An unexpected error occurred." Logged at SEVERE (`UnexpectedErrorMapper.java:17-23`, `HttpProblem.java:40-42`).

**Success content types.** Class-level `@Produces(application/json)` (`DeviceResource.java:34`, `PositionResource.java:34`, `HealthResource.java:9`). No charset is set. 202, 204 and the 404/405 bodies set nothing in code.

**CORS** (`CorsFilter.java`, servlet filter on `/*`, `web.xml:12-15`)
- Allowed origin: `http://localhost:5173` from the `origins` init param (`web.xml:7-10`). Exact string match.
- Every response gets `Vary: Origin` (`CorsFilter.java:32`).
- `Access-Control-Allow-Origin` only when the origin matches (`:33-34`).
- Preflight (`OPTIONS` plus `Access-Control-Request-Method`) from an allowed origin: 204, `Access-Control-Allow-Methods: GET, POST, PUT, DELETE`, `Access-Control-Allow-Headers: content-type` (`:35-39`). No Max-Age, no credentials.
- Other preflights fall through to JAX-RS (`:42`).

**JSON reading** (`JsonBody.java`, used by `DeviceResource.java:106-116` and `PositionResource.java:48`)
- Content-Type must be `application/*` with subtype `json` or `*+json`, case-insensitive. Otherwise 415 (`JsonBody.java:38-42`). No `@Consumes` anywhere.
- Body read as UTF-8 regardless of charset parameter (`:43`).
- One top-level JSON value only; trailing content gives 400 (`:44-50`). Empty body gives 400 (`:54`).
- Numbers: `JsonNumber.doubleValue()` (`:68`). A string in a number field is a shape error (`:91`).
- Explicit null is read as absent for `JsonBody.value` (`:88`). Position-specific rules: missing `deviceId` becomes the all-zero id (`PositionResource.java:112-113`). Explicit null `deviceId`, `lat`, `lng` is an error (`:115-116`, `:125-126`). A missing `lat` or `lng` is read as 0 (`:128`).
- Timestamps: regex, offset optional, then `DatatypeFactory` (`JsonBody.java:24-25,76-83`).
- Batch: array of at most 100 (`PositionResource.java:75-78`, `PositionService.java:29`). Any null item gives 400 (`:82-90`). Empty array gives 400 "At least one position is required." (`:91-93`).
- Precedence: a bad item throws before the null check runs (`:85`), so `[null, {bad}]` gives the shape message. Test at `parity/parity.test.mjs:206-209`.

**JSON writing** (`JsonViews.java`, `PositionResource.java:131-149`)
- Built with JSON-P as strings.
- Missing values are written as `null` (`JsonViews.java:20,41-42,48`; `PositionResource.java:140`).
- Timestamps: `SimpleDateFormat` `yyyy-MM-dd'T'HH:mm:ss.SSS'Z'`, UTC, millisecond precision (`JsonViews.java:55-58`).
- Batch summary: `{accepted, rejected, items:[{index, deviceId, accepted, errorKind, error}]}` (`PositionResource.java:136-148`).
- `errorKind` is `Kind.ordinal()`: VALIDATION 0, NOT_FOUND 1, CONFLICT 2 (`PositionResource.java:142`; `ServiceException.java:12`).

**Limit** (`DeviceResource.java:87-94`): `@QueryParam` String, default "50", `Integer.parseInt`. Failure gives 400 "limit must be a number." Range check is in the service: 400 "limit must be between 1 and 200." (`PositionService.java:97`). The parse runs before the device lookup, so `?limit=0` on an unknown device is 400 (`parity/parity.test.mjs:269`).

**Order of checks.** PUT reads the body before the id (`DeviceResource.java:74-75`). Service validation runs before the lock (`DeviceService.java:67-68`). Result: a bad body or bad field on an unknown device is 400, not 404.

**Locks and rollback.** `DeviceService.lock` uses `PESSIMISTIC_WRITE` (`DeviceService.java:46-50`). `PositionService.lockInOrder` takes the same lock (`PositionService.java:111`, comment at `DeviceService.java:43-44`). `ServiceException` is `@ApplicationException(rollback = true)` and checked (`ServiceException.java:5-7`).

**Duplicate IMEI.** `DeviceService.flush` turns a `PersistenceException` into CONFLICT when the message chain contains `UQ_DEVICE_IMEI` (`DeviceService.java:81-99`). Detail "IMEI <normalised imei> is already registered." (`:86`).

**Body size.** No limit in `modern/src/main` or `WEB-INF`. `modern/server/wildfly/configure.cli` sets none. Behaviour is described only in `docs/differences.md:14` (413 with an HTML page, legacy 500). Not found in the code.

**Unsupported method.** Parity expects 405 for PATCH on `/api/devices` (`parity/parity.test.mjs:115`). Only the status is compared (`docs/parity.md:16`). No code sets the 405 body or `Allow`.

## Traps

1. Spring's default for a malformed typed id is 400. The contract wants 404 (`docs/architecture.md:71`). Only a regex on the path variable gives 404.
2. Spring's default error body is not `problem+json` with these keys (`HttpProblem.java:44-51`). Any `ProblemDetail` setting must match `type`, `title`, `status`, `detail` exactly. Parity compares title, status and detail (`docs/parity.md:11`).
3. `errorKind` must stay a number, and `null` fields must stay present. Jackson's defaults for null inclusion and enum serialisation need checking against `PositionResource.java:140` and `JsonViews.java:20`.
4. Explicit null versus missing differs per field (`PositionResource.java:112-128`). Jackson's default null handling does not match this.
5. Jackson's default coercion accepts strings as numbers (e.g. `"5"`). `JsonBody.java:91` rejects them. Parity tests this (`parity/parity.test.mjs:183`).
6. Unknown JSON fields are ignored today (`Input` reads named fields only, `DeviceResource.java:123-127`). Spring Boot's Jackson defaults are also lenient on this, but a plain ObjectMapper is not.
7. Timestamps: JSON is written with a literal `Z` and milliseconds (`JsonViews.java:56`). Jackson's default `Date` output is an offset form and may be epoch numbers unless configured. Verify.
8. Offset-less timestamps (`JsonBody.java:25`) go through `toGregorianCalendar()` with no zone, so they take the JVM default zone. Not in `differences.md`, not covered by parity tests. Code reading only.
9. Spring's default preflight answers differ: 403 for a disallowed origin, 200 for an allowed one (legacy and modern send 204). Parity allows 200 or 204 (`parity/parity.test.mjs:276`). `Vary` also differs (see fact above).
10. The 413 body limit (`differences.md:14`) is set nowhere in the repo. Spring Boot's embedded Tomcat does not limit JSON bodies by default, so this approved difference could silently disappear.
11. `UnexpectedErrorMapper` maps every `Exception` to 500 problem+json. Spring's default for unexpected errors is different, and `ServiceException` must still map to 400/404/409.
12. The 409 depends on the text `UQ_DEVICE_IMEI` (`DeviceService.java:94`). Hibernate 7.4 logs a second error (`25P02`) on PUT (backlog trap).
13. `PositionResource` lower-cases ids with the default locale (`PositionResource.java:116,119`). `DeviceResource` uses `Locale.ROOT` (`:103`). Hex-only GUIDs make this harmless, but a port should not copy the inconsistency.
14. `CorsFilter` (`CorsFilter.java:42`) runs before routing. A Spring port with `@CrossOrigin` would not cover the same paths (404s and 405s included).
15. Accept header: `@Produces` gives 406 for `Accept: application/xml` in the legacy app (`docs/parity.md:31`). Modern behaviour is untested. Spring's default is also 406 when no XML converter exists.
16. Trailing unknown `limit` parameters and repeated `limit` values are not defined by the code. `@QueryParam` takes the first value in JAX-RS. Spring's conversion of repeated values differs.

## Unknowns

- Body and `Allow` header of the container 404 and 405 responses (not set in code).
- Charset on success responses (not set in code).
- Whether modern returns 406 for `Accept: application/xml` (no modern test).
- Exact 413 limit and where it is configured (not found).
- Whether `PositionService.ingest` (not read; service area) writes rows before it returns item errors in a batch.
- Whether the `Location` header is compared as relative or absolute beyond "leads to the device" (`parity/parity.test.mjs:30-31`).
