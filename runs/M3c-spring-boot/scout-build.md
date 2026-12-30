# Scout: build and configuration (M3c)

## Facts
- Packaging is a WAR with `finalName` gps, JAKARTA EE API `provided`, JUnit 5.11.4 and parsson in test scope: `modern/pom.xml:8,17-41,45`. No Spring dependency or plugin exists yet. Surefire argLine `-Duser.timezone=UTC`: `pom.xml:62`. JDBC jar copied to `target/server` at package: `pom.xml:66-88`.
- commons-io 2.11.0 is pinned on purpose (CVE, M3d): `pom.xml:23-28`. Used by `JsonBody.java:19`.
- Dockerfile: build stage `mvn -B -q package` runs tests, `Dockerfile:5`. `reports` stage copies `target/surefire-reports/*.xml`, `Dockerfile:7-9`. Runtime is WildFly 42.0.1 with sha check, `Dockerfile:13-15`. Runs `configure.cli`, copies `gps.war` to `deployments/ROOT.war`, `Dockerfile:17-21`. CMD sets port 8080 and UTC, `Dockerfile:25`. Build context copies only `pom.xml` and `src` at `Dockerfile:3-4`. `server/` is copied only in the runtime stage, `Dockerfile:17`.
- `modern/server/wildfly/configure.cli`: creates the `GpsDS` datasource at `java:/jdbc/GpsDS`, with env `DB_HOST`, `DB_PORT`(5432), `DB_USER`(gps), `DB_PASSWORD`(gps), pool 2 to 20, `configure.cli:6`. Sets the EE default datasource, `:8`. Removes the root Undertow location, `:7`.
- compose `modern` service: build `./modern`, sets only `DB_HOST=modern-db`, port `127.0.0.1:8080`, healthcheck `curl /health` with 60s start period, `compose.yml:23-28`. DB schema mounted from `modern/db/schema.sql`, `compose.yml:20`. Constraint `UQ_DEVICE_IMEI` at `modern/db/schema.sql:8`.
- Web config: `web.xml` registers `CorsFilter` with `origins` = `http://localhost:5173`, `web.xml:4-15`. `beans.xml` and `persistence.xml` exist under `src/main` (found by glob; no `application.yml` or other Spring config found in `modern/`).
- Gates: `modern build and tests` runs `docker compose build modern` and the reports stage into `modern/target/surefire-reports`, `gates.json:21`. `parity vs modern` runs `docker compose up -d --wait modern` then `parity.mjs --url http://localhost:8080`, `gates.json:24`. Phase is 4, so `work packages` is due, `gates.json:2,17`.
- `checks.mjs`: `readReports` reads `*-reports/*.xml`, keyed `Class.method` using the last segment of `classname`, `checks.mjs:40-50`. `evidence` needs every AC row in change.md to name a passed test, `checks.mjs:57-71`. `workPackages` applies when `state.json` pipeline is `agent team` (it is), `checks.mjs:74-76`. It requires every changed `modern/`, `web/`, `simulator/`, `k8s/` or `compose.yml` file to be owned, `checks.mjs:86-87`. Protected policy is read from the base branch, `checks.mjs:22-23`.
- Protected areas: `.claude/`, `scripts/`, `tests/harness/`, `gates.json`, `CLAUDE.md`, `docs/constitution.md`, `.github/` from phase 1; `parity/` and `legacy/` from phase 4, `.claude/protected.json:5-15`.
- Roles: test-writer may write any path containing `/src/test/` (unanchored), `roles.json:6`. Implementer may write `^(modern|web|simulator|k8s)/` and `^compose.yml$`, denied `/src/test/`, `roles.json:7`.
- `runs/M3c-spring-boot/change.md`: Evidence table (lines 15-16) and Work packages table (lines 23-24) are empty. ACs are none. `state.json` has `pipeline: agent team`, `gates: []`.
- Tests in `modern/src/test/` (test-writer only): `JakartaNamespaceTest.java`, `JavaVersionTest.java`, `JsonBodyTest.java`, `timestamps-java8.tsv`. `src/test/java8/RecordTimestamps.java` is not compiled by Maven (its own comment, `RecordTimestamps.java:6`).

## What breaks when the WAR and WildFly go
- `JakartaNamespaceTest.descriptors_use_jakarta_namespaces` (`JakartaNamespaceTest.java:52-57`) reads `META-INF/persistence.xml`, `WEB-INF/web.xml`, `WEB-INF/beans.xml` and walks `src/main` for `.xml`. It fails if those files go. `no_class_uses_java_ee_packages` (`:38-48`) also breaks if `src/main/java` or `target/classes` changes shape.
- `JavaVersionTest` (`JavaVersionTest.java:16`) loads `JsonBody.class` by resource name. It breaks if `JsonBody` moves or is renamed.
- `JsonBodyTest` (`JsonBodyTest.java:10,31,39`) imports `jakarta.json` and calls `JsonBody.date`. Its compile needs JSON-P on the classpath. Today that comes from `jakartaee-api` (provided, `pom.xml:17-22`), and the parsson comment says the server provides it at run time (`pom.xml:35`). Removing the EE API drops that.
- `JsonBody.java:9-18,43-49` imports `jakarta.ws.rs`, `jakarta.json`, `commons-io`. Main code needs them on the compile classpath.

## Traps
1. `ServiceException` is checked and marked `@ApplicationException(rollback = true)` (`ServiceException.java:6-7`). Spring commits on checked exceptions by default. `DeviceService.flush` throws the CONFLICT after a failed flush (`DeviceService.java:81-90`), so the transaction must roll back.
2. Rollback has no behaviour test. `docs/parity.md:35` says turning it off fails no test. No Java test covers services, locks or rollback (test list above).
3. Locks: `DeviceService.lock` (`:46-55`) and `PositionService.lockInOrder` (`:106-117`) take `PESSIMISTIC_WRITE`. The id order comes from a `TreeSet` (`PositionService.java:46`). `trail` takes no lock (`:95-103`). Parallel tests (`parity/parity.test.mjs:302-331`) are timing-dependent (`docs/parity.md:38`).
4. Malformed id: the JAX-RS GUID template (`DeviceResource.java:38,57,71,79,86`) gives 404 today. Spring's path binding can answer 400. `parity.md:16` says only the status is compared for a malformed id.
5. Error body: `HttpProblem.response` writes `type`, `title`, `status`, `detail` as `application/problem+json` (`HttpProblem.java:44-52`). `title` and `detail` are compared exactly (`parity.md:11`).
6. `errorKind` is the enum ordinal (`ServiceException.java:11`, `PositionResource.java:142`). Null `errorKind` and `error` are written explicitly (`PositionResource.java:140`). The test asserts `errorKind: null` (`parity.test.mjs:199`). Jackson omits nulls unless configured.
7. Duplicate IMEI: 409 depends on the text `UQ_DEVICE_IMEI` in the exception chain (`DeviceService.java:92-99`).
8. JSON bodies are parsed by hand (`JsonBody.java:38-59`). Date rules use `DatatypeFactory` with a regex (`:24-25,71-84`). `JsonBodyTest` pins 28 accepted and 14 rejected values (`JsonBodyTest.java:31,39`). Jackson would change this.
9. CORS: only `http://localhost:5173` is allowed (`web.xml:9`). Preflight answers 204 with methods `GET, POST, PUT, DELETE` and header `content-type` (`CorsFilter.java:35-38`). `Vary: Origin` is always added (`:32`).
10. Time zone: the DB columns have no zone. UTC is set in two places: Dockerfile CMD (`Dockerfile:24-25`) and surefire (`pom.xml:62`). Nothing in the repo sets it for a Spring runtime. Spring must keep UTC.
11. Datasource env names: `configure.cli:6` reads `DB_PORT`, `DB_USER`, `DB_PASSWORD`, with defaults. Compose sets only `DB_HOST` (`compose.yml:25`). Names and defaults must stay the same.
12. Health: `/health` (`HealthResource.java:8`, `parity.test.mjs:20`, `compose.yml:28`). Spring Boot's default is `/actuator/health`. Not found: any Spring config that maps it.
13. Surefire XML gate: if any test fails, `mvn package` fails and the reports stage produces nothing (`Dockerfile:5,8-9`). Evidence then shows `did not run`.
14. `readReports` keys by the last segment of `classname` (`checks.mjs:47`). Renamed or moved test classes change the evidence keys, so change.md must match.
15. `pom.xml` JDBC jar copy to `target/server` (`:66-88`) and `Dockerfile:16` exist only for WildFly. Nothing in Spring needs them.
16. The `parity vs modern` gate runs after `--wait`, which needs the healthcheck to pass within the 60s start period (`compose.yml:28`).

## Unknowns (code alone cannot answer)
- Whether Spring Boot's 400 for a malformed id, its error body, and its JSON null handling can match parity without custom code. Not found in the repo.
- Whether `@Transactional` rollback reproduces the EJB behaviour for `DeviceService.create/update/delete` after a failed flush. Not found.
- Whether Hibernate 7.4 logs `25P02` on `PUT` (the backlog mentions it; the repo has no Hibernate dependency yet).
- The current parity pass status on :8080 for the modern app. Not run.
- Gaps in `docs/parity.md` relevant here: only rollback (`:35`) and the preflight log line (`:36`). Malformed-id body is a known exclusion (`:16`).
