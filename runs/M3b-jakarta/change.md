# M3b From `javax` to `jakarta`

## Goal
`modern/` uses only `jakarta.*` for its enterprise APIs, runs on a server that supports them, and still passes the same parity suite.

## Decisions
- **WildFly 42.0.1.Final, Jakarta EE 11, Java 21.** Same server family, so `configure.cli` and the image barely change. It is the current line, and M3c removes it.
  An EE 10 release would mean an older line. As far as I know, EE 11 is also the level of Spring Boot 4 (Hibernate 7), so persistence surprises
  would show up here, before EJB moves. M3c confirms its own version. Server facts come from a web search, not from a download.
- **Rename only, with `JavaxMigrationToJakarta`.** Not the wider EE 10 or EE 11 recipes, which also change APIs. Versions and leftovers are edited by hand.
- **Two implementer packages in sequence, not one.** The orchestrator commits once per wave, so this puts the recipe in its own commit (rule 7).

## Out of scope
- Spring, removing EJB or JNDI, `commons-io`, the PostgreSQL driver version, `weblogic.xml`, `legacy/`, `parity/`, the schema
- `src/test/java8/RecordTimestamps.java`: it needs `javax.xml.bind` and JDK 8. `javax.xml.datatype` in `JsonBody` also stays: it is part of the JDK.

## Acceptance criteria
- **AC-1** The modern build shall produce no class that refers to a Java EE `javax` package.
- **AC-2** The deployment descriptors shall use the `jakarta.ee` namespaces and none from `xmlns.jcp.org`.
- **AC-3** When the parity suite runs against the modern app on the new server, the app shall pass every test, with `parity/` unchanged.
- **AC-4** If an IMEI is already registered, then the app shall answer 409, not 500, with the new persistence provider.
- **AC-5** If a body is empty, malformed or has the wrong shape, then the app shall answer 400 and store nothing, with the new JSON provider.
- **AC-6** If an id is malformed, a method is not supported or the content type is not JSON, then the app shall answer 404, 405 or 415.
- **AC-7** When a position has a timestamp, the app shall read the same instant as before, and reject the same impossible dates.
- **AC-8** While requests for the same devices run in parallel, the app shall lose no position, keep only the last 200 and not deadlock.

## Evidence
AC-3 names tests from each area; the `parity vs modern` gate requires all 47. A `javax` server can't serve these classes, so AC-1 and AC-3 together prove the server.

| AC | Test |
|---|---|
| AC-1 | `JakartaNamespaceTest.no_class_uses_java_ee_packages` |
| AC-2 | `JakartaNamespaceTest.descriptors_use_jakarta_namespaces` |
| AC-3 | `Health.returns_ok`, `Devices.create_returns_the_device_and_its_location`, `Devices.delete_removes_the_device_and_its_positions`, `Ingest.one_bad_item_does_not_reject_the_batch`, `Latest.goes_by_recorded_time_not_arrival`, `Trail.goes_by_arrival_newest_first`, `Cors.only_the_web_app_origin_is_allowed` |
| AC-4 | `Devices.duplicate_imei_conflicts` |
| AC-5 | `Devices.create_rejects_bodies_that_are_not_a_device`, `Ingest.rejects_malformed_bodies`, `Ingest.rejects_nulls_and_wrong_types_without_storing_anything`, `Ingest.a_null_or_malformed_item_rejects_the_whole_batch` |
| AC-6 | `Devices.malformed_id_is_404_not_400`, `Devices.unsupported_method_is_405`, `Devices.writes_require_json_content_type` |
| AC-7 | `JsonBodyTest.reads_the_same_instants_as_java_8`, `JsonBodyTest.rejects_the_same_dates_as_java_8`, `Ingest.offsets_are_understood` |
| AC-8 | `Ingest.parallel_batches_lose_nothing`, `Parallel.batches_naming_devices_in_any_order_all_succeed`, `Parallel.batches_keep_only_the_last_200_positions`, `Parallel.a_device_can_be_deleted_while_it_reports` |

## Work packages
| Package | Agent | Wave | Owns | Work |
|---|---|---|---|---|
| T1 | test-writer | 1 | `modern/src/test/java/` | `JsonBodyTest` imports `jakarta.json`, nothing else changes in it. New `JakartaNamespaceTest` |
| T2 | implementer | 2 | `modern/src/main/`, `modern/pom.xml` | Run the recipe. No hand edits |
| T3 | implementer | 3 | `modern/src/main/`, `modern/pom.xml`, `modern/Dockerfile`, `modern/server/` | What the recipe left, the server, and a green build |

The build is red after waves 1 and 2, on purpose. Only wave 3 has to pass the gates.

**T1.** `JakartaNamespaceTest` is in `com.example.gps.web`. AC-1: read every `.class` under `target/classes` as ISO-8859-1 and fail on
`javax/(annotation|ejb|enterprise|inject|json|persistence|servlet|transaction|validation|ws|xml/bind)/`; also fail if no class is found. AC-2: read
`src/main/resources/META-INF/persistence.xml`, and `web.xml` and `beans.xml` in `src/main/webapp/WEB-INF/`. Check the namespace, not the version.

**T2.** Run from the repo root in PowerShell, with exact versions (the newest releases on Maven Central), never `LATEST`:
```
docker run --rm -v "${PWD}/modern:/src" --mount type=tmpfs,target=/src/src/test -v gps-rewrite-m2:/root/.m2 -w /src maven:3.9-eclipse-temurin-21 mvn -B "org.openrewrite.maven:rewrite-maven-plugin:<version>:runNoFork" "-Drewrite.recipeArtifactCoordinates=org.openrewrite.recipe:rewrite-migrate-java:<version>" "-Drewrite.activeRecipes=org.openrewrite.java.migrate.jakarta.JavaxMigrationToJakarta"
```
- The empty `tmpfs` hides the tests, because an implementer may not change them and the guard can't see what Docker writes. `runNoFork`, because the tests don't compile yet.
- The plugin stays out of the POM. Afterwards `git status` must show changes only in the owned paths. Run it again: the second run must change nothing.
- Report the exact command and versions; the orchestrator puts them in the commit message. If the recipe fails, report it. Don't rename by hand.

**T3.**
- POM: `jakarta.platform:jakarta.jakartaee-api` 11.0.0 (provided). For tests, `org.eclipse.parsson:parsson` 1.1.x replaces `org.glassfish:javax.json`.
- Descriptors: `persistence` 3.2, `web-app` 6.1, `beans` 4.1. Keep all other content.
- Dockerfile: download the release from GitHub, compute its SHA-256, pin it, and compare the file with the checksum the project publishes, if there is one.
  If 42.0.1.Final isn't there, use 42.0.0.Final and say so. Confirm that the standard zip supports EE 11, not only WildFly Preview.
- `configure.cli`: `javax.transaction.api` becomes `jakarta.transaction.api`. Check that `javax.api` and the connection checker class exist in the
  new server; if `javax.api` is gone, use `java.se`. Keep the pool, JNDI name and UTC.
- Change Java code only where a build or parity failure requires it, and report each case.
- Run the gate commands for the modern build and parity. Then send the requests listed below to both apps, and report both answers and the Hibernate version.

## Behaviour differences
None expected for the web map or the simulator. These are outside the parity suite and may change, so T3 compares legacy (:7001) with modern (:8080):
- JSON nested 500, 1,500 and 5,000 levels deep, and a number with more than 1,100 digits. I recall that Parsson limits both. Entry 2 in `docs/differences.md` may need new text.
- `1e99999999999` and `1e2147483648` as numbers, and a NUL character in a name
- `recordedAt` of `0001-01-01T00:00:00Z` and `1500-01-01T00:00:00Z`, read back: Hibernate may bind old dates differently
- `Accept: application/xml`, a URL that doesn't exist, `limit=abc`, a preflight from an unknown origin, a body over 10 MB
- Two simultaneous requests with the same new IMEI: one 201 and one 409

A hand-written client could notice these. Any that differ are proposed for `docs/differences.md` and wait for the merge.

## Risks and assumptions
- **Hibernate moves several major versions.** Most exposed: the attribute named `key` in queries, flushing before the bulk delete, and the constraint name in the error text (AC-4).
  PostgreSQL locks may become `FOR NO KEY UPDATE`. They still exclude each other, and AC-8 checks it.
- **Rollback has no behaviour test** (`docs/parity.md`). Here only the annotation's package changes, and AC-1 covers that. M3c needs the real test.
- The PostgreSQL driver stays at 42.2.30. If the new Hibernate rejects it, T3 reports the error before upgrading.
- Artifact versions and recipe names above come from memory. T2 and T3 confirm them on Maven Central and report any correction.
- After the merge, `docs/architecture.md` needs the real Hibernate version and the server used by `modern/`. The orchestrator writes that.
