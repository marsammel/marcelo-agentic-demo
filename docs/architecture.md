# Architecture

## Target layout
```
parity/     black-box HTTP tests (JUnit 5). Know a base URL and nothing else.
legacy/     Java 8 WAR on WebLogic 12.2.1.4: JAX-RS, EJB, JPA, JNDI data source
modern/     Java 21, Spring Boot, container image
web/        React map, copied from marcelo-gps-demo. The same build serves both apps.
k8s/        Kubernetes manifest for modern/
```

```
                     ┌────────────► legacy  :7001 ──► its own database
simulator, web, parity
                     └────────────► modern  :8080 ──► its own database
```
The .NET app in `marcelo-gps-demo` (:5080) is the first reference: the parity suite has to pass there before it judges Java.

## Decisions

**1. The parity suite comes first and sees only HTTP.** Written against a working app, it can't be shaped to fit the migration.

**2. The legacy app uses what makes real ones hard to move.** Session beans, container transactions, a JNDI data source,
`javax.*`, `weblogic.xml` and an outdated library with a published vulnerability. Java 8 with Spring Boot would skip all of that.

**3. Leave WebLogic instead of upgrading it.** WebLogic 15.1.1 on Java 21 is a valid path, with OpenRewrite recipes from Oracle,
and it's the better choice when an app depends heavily on JMS, XA or T3, or when the deadline is close. This app needs none of those, so a container
with no licence is simpler to run and scale. The cost is replacing EJB and JNDI by hand.

**4. OpenRewrite for mechanical changes, Claude for the rest.** A recipe gives the same result every time and is cheap to review.
Agents handle what needs judgement: EJB to Spring, transactions, configuration.

**5. If WebLogic setup takes more than half a day, use TomEE.** The code stays Java EE; only the server changes. Say so in the demo.

## Contract, read from the .NET source
M1 must confirm each of these against the running app before turning it into a test.

| Method | Route | Success | Errors |
|---|---|---|---|
| GET | `/health` | 200 | |
| GET | `/api/devices` | 200, oldest first | |
| POST | `/api/devices` | 201 + `Location` | 400, 409 duplicate IMEI, 415 |
| GET, PUT, DELETE | `/api/devices/{id}` | 200, 200, 204 | 404; PUT also 400, 409, 415 |
| POST | `/api/ingest/positions` | one item: 202; batch: 200 with counts | 400, 404 (one item), 415 |
| GET | `/api/positions/latest` | 200, by device name, ignoring case | |
| GET | `/api/devices/{id}/positions?limit=50` | 200, newest received first | 400 outside 1 to 200, 404 |

**Traps: likely to differ between .NET, JAX-RS and Spring**
- `errorKind` in batch results is an enum that .NET probably writes as a number (0, 1, 2), not a name.
- Timestamps: .NET writes up to 7 decimals and an offset. Java's defaults differ. Decide whether parity means same text or same instant.
- "Latest" goes by `recordedAt`; the trail goes by order of arrival. Out-of-order positions show the difference.
- An id that isn't a GUID doesn't match the .NET route, so the 404 may have an empty body. Spring and JAX-RS may answer 400.
- PUT checks the body before the id: a bad body on an unknown device is 400, not 404.
- Null fields are present in the JSON, not left out.
- Colour is stored in lower case; name and IMEI are trimmed.
- One bad item in a batch doesn't reject the others, but a `null` item rejects the whole batch.
- Only the last 200 positions per device are kept.
