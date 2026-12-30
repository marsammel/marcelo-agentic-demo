# Architecture

## Target layout
```
parity/     black-box HTTP tests (Node, no dependencies). Know a base URL and nothing else.
legacy/     Java 8 WAR, Java EE 8: JAX-RS, EJB, JPA, JNDI data source. Runs on WildFly 26; WebLogic 14.1.1 next
modern/     Java 21, Spring Boot, container image
simulator/  sends the same positions to one or several apps
web/        React map, copied from marcelo-gps-demo. The same build serves both apps.
modern/k8s/ Kubernetes manifest, inside modern/ so that its build can test it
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

**3. WebLogic 14.1.1 with Java 8, not 12.2.1.4.** The demo runs on a Mac. Oracle publishes 14.1.1 developer images with JDK 8 and lists ARM64 builds for
its newer images; confirm the exact tag before relying on it. It's still Java EE 8 and `javax.*`, so the migration is the same.

**4. Leave WebLogic instead of upgrading it.** WebLogic 15.1.1 on Java 21 is a valid path, with OpenRewrite recipes from Oracle,
and it's the better choice when an app depends heavily on JMS, XA or T3, or when the deadline is close. This app needs none of those, so a container
with no licence is simpler to run and scale. The cost is replacing EJB and JNDI by hand.

**5. OpenRewrite for mechanical changes, Claude for the rest.** A recipe gives the same result every time and is cheap to review.
Agents handle what needs judgement: EJB to Spring, transactions, configuration.

**6. WildFly 26 is the default server for the legacy app; WebLogic is the goal.** Both run the same Java EE 8 WAR on Java 8. WildFly is free and
downloads without an account, so the demo never depends on a licence. The WAR already has a `weblogic.xml`, but **it hasn't been deployed on WebLogic yet**.
Until it has, say WildFly.

**7. The outdated library is commons-io 2.11.0** (CVE-2024-47554, fixed in 2.14.0). The flaw is in `XmlStreamReader`, which neither app calls.
So a scanner flags it, but the app isn't exploitable through it: upgrade it, and explain why it isn't an emergency.
`modern/` is on 2.22.0 since M3d. `legacy/` is frozen and keeps 2.11.0, as the "before".

**8. `modern/` is Spring Boot 4.2 on a plain Java 21 image, with no application server.** It keeps the hand-written JSON code and Parsson, so the wire
format doesn't move, and rolls back on any exception, as one global rule.

## Waiting to break in the migration
Real legacy habits in this code that Java 21 or Spring will not accept as they are:
- `javax.xml.bind.DatatypeConverter` came with the Java 8 JDK and was removed in Java 11
- `javax.*` everywhere, and Hibernate 7 behind JPA instead of 5
- EJB transactions roll back on `@ApplicationException(rollback = true)`. Spring doesn't roll back on checked exceptions by default
- Timestamps without a time zone, correct only because the server runs in UTC
- Entities are read after their transaction ends, so a missing `JOIN FETCH` fails at run time and not at compile time

## Contract
Confirmed against the running .NET app. The tests in `parity/` are the authority; [parity.md](parity.md) says what "the same" means.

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
- `errorKind` in batch results is an enum written as a number (0 validation, 1 not found), not a name.
- Timestamps: .NET writes up to 7 decimals and an offset. Java's defaults differ. Parity compares the instant.
- "Latest" goes by `recordedAt`; the trail goes by order of arrival. Out-of-order positions show the difference.
- An id that isn't a GUID doesn't match the .NET route, so it answers 404 with no body. Spring and JAX-RS may answer 400.
- PUT checks the body before the id: a bad body on an unknown device is 400, not 404.
- A position without `deviceId` is read as the all-zero id, so the answer is 404, not 400.
- Null fields are present in the JSON, not left out.
- Colour is stored in lower case; name and IMEI are trimmed.
- One bad item in a batch doesn't reject the others, but a `null` item rejects the whole batch.
- Only the last 200 positions per device are kept.
