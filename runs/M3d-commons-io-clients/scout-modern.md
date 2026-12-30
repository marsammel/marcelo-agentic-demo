# Scout: commons-io and the modern exit-on-no-database note (M3d)

Scope: commons-io declarations and uses in modern/ and legacy/ (read only), tests, docs, compose.yml restart and health settings. Nothing was built or run, and no advisory database was queried.

## Facts

- `modern/pom.xml:42-47`: commons-io 2.11.0 pinned explicitly, with the comment "Outdated on purpose: CVE-2024-47554, fixed in 2.14.0. See docs/architecture.md."
- `legacy/pom.xml:24-29`: the same pin and comment. Legacy is frozen.
- `modern/src/main/java/com/example/gps/web/JsonBody.java:19-20,63`: the only modern uses. `IOUtils.toByteArray(new BoundedInputStream(body, LIMIT + 1))` reads the request body with a 10 MB cap (`LIMIT` at :28). Lines 63-66 then return 413 when the body is over the limit.
- `legacy/src/main/java/com/example/gps/web/JsonBody.java:19,40`: legacy uses `IOUtils.toString(body, "UTF-8")` with no cap in this code. The 10 MB limit there is WildFly's, per the comment in modern at :27.
- Only `JsonBody` imports commons-io in either app. Its callers are the resource classes that read request bodies (`DeviceResource`, `PositionResource`, not reopened here).
- The doc reason: `docs/architecture.md:25,41-42` (decision 2 and 7). The library is kept as a realistic legacy trait with a published flaw. The flaw is in `XmlStreamReader`, which the app never calls. Decision 7 says "upgrade it, and explain why it isn't an emergency."
- `runs/M3a-java-21-build/change.md:19` and `runs/M3c-spring-boot/change.md:74`: the pin was kept "until its own slice", with the comment as the record. `runs/M3c-spring-boot/review-1-security.md:48-49`: an OSV lookup returned only Tomcat and commons-io 2.11.0 among 57 jars checked. It also says the code uses only `IOUtils` and `BoundedInputStream`.
- Tests covering the body reader: `modern/src/test/java/com/example/gps/web/WebContractTest.java:58-63` (`@SpringBootTest` on a random port, services mocked). `:208-226` covers the 10 MB limit: over by one byte, chunked, multi-byte counting, and exactly at the limit. `:108` and `:175` cover 415 paths. `:421-426` is the helper for 415 and 413. `modern/src/test/java/com/example/gps/web/JsonBodyTest.java:28-46` covers only date parsing, not the body reader. No test targets `BoundedInputStream` directly.
- Parity: `parity/parity.test.mjs:68-70` checks 415 for POST, PUT and ingest. No parity test for 413 was found.
- Modern compose: `compose.yml:23-28`. `modern` has `build: ./modern`, `DB_HOST: modern-db`, `depends_on: modern-db: condition: service_healthy`, and a healthcheck `curl -fs http://localhost:8080/health` with `interval 3s, start_period 60s, retries 20`. No `restart:` key.
- `compose.yml:17-21`: `modern-db` uses `postgres:16-alpine`, with a healthcheck `psql ... SELECT 1 FROM device LIMIT 1` every 2s, 30 retries. Its schema is mounted from `./modern/db/schema.sql`.
- No restart policy exists for any service in `compose.yml` (checked: `restart`, `on-failure`, `always`, `unless-stopped` not found). `legacy` has the same shape at `compose.yml:10-15`.
- `modern/Dockerfile:19`: `CMD ["java", "-Duser.timezone=UTC", "-jar", "/app/app.jar"]`. No restart settings in the image.
- `modern/src/main/resources/application.yml:2-9`: `spring.datasource.url` uses `DB_HOST` with default `localhost`. Hikari `connection-timeout: 10000`. No `initialization-fail` or similar setting was found.
- Not found: `k8s/` (listed in `docs/architecture.md:10`), any `.github/` workflow, and any code path that tolerates a missing database at startup.
- The backlog note: `backlog/M3-migration.md:12`.
- Simulator and map, in the same item: `compose.yml:31` sets `VITE_API_URL: http://localhost:7001` (legacy only). `compose.yml:38` sets `API: http://legacy:7001` for the simulator. `simulator/simulator.mjs:8` defaults to `localhost:7001`. The simulator's own usage example at `:4` names both apps. Nothing in compose points either client at `modern`.

## Traps

1. `modern/pom.xml:44-46` pins the version explicitly, so any version managed by the Spring Boot 4.2.0 parent (`modern/pom.xml:8`) is overridden. An upgrade must change this line, and the comment at :42 will then be false.
2. The same stale comment is at `legacy/pom.xml:24`. Changing the legacy pin would touch the frozen app.
3. `architecture.md:41` says "the app only calls `IOUtils`". The code also uses `BoundedInputStream` (`JsonBody.java:20,63`). The doc is incomplete on this point.
4. The 413 limit depends entirely on `BoundedInputStream` (`JsonBody.java:63-64`). A change in that class's behaviour in 2.14.0 would change the 413 wire result. The test at `WebContractTest.java:208-226` is the only guard.
5. Order of checks: content type is validated before size (`JsonBody.java:49-62` before :63). A body that is both oversized and the wrong type gets 415. Keep this order.
6. Charset: modern decodes the bytes as UTF-8 (`JsonBody.java:67`). The `charset` parameter is ignored (:54), as in legacy (`legacy/.../JsonBody.java:40`). Both match today, but only by convention.
7. The legacy 10 MB limit lives in WildFly, not in the code (`legacy/.../JsonBody.java:40`). Parity on 413 can't be read from the source.
8. `compose.yml:23-28`: `modern` has no restart policy, so after it exits it stays down. `depends_on` (:27) only orders the first start. A database that fails later leaves `modern` down with no restart.
9. `compose.yml:28`: the healthcheck does not restart a failing container. Compose reports it unhealthy and does nothing.
10. `compose.yml:21`: "healthy" for `modern-db` means the `device` table exists, because the check queries it. That is inference from the query, not a tested behaviour.
11. `modern/target/` holds a stale `commons-io-2.11.0.jar` and an old `gps.war` (both from earlier builds). Do not use them as evidence of the current build.
12. `compose.yml:31,38` and `simulator/simulator.mjs:8`: no client in compose reaches `modern`. The backlog says "pointed at both apps", so this differs from the item's intent.

## Unknowns

- The advisory: this scout did not query NVD or OSV. The fix version (2.14.0) and the flaw location (`XmlStreamReader`) come from the repo's docs only. Whether `BoundedInputStream` or `IOUtils.toByteArray` changed behaviour in 2.14.0 is not known.
- Whether Spring Boot 4.2.0's dependency management manages commons-io, or whether any starter pulls it in transitively. `mvn dependency:tree` was not run.
- Whether `modern` really exits without its database. The backlog says so. Nothing was run, and the exit code and timing are not known.
- Whether `k8s/` exists or ever did. The architecture doc lists it, and no files were found.
- Whether WebContractTest needs a live database. It mocks the services, but its properties block was not read in full.
- Why the pin was "deliberately" kept in modern through M3a to M3c is documented only as sequencing (`runs/M3a-java-21-build/change.md:19`). No other reason was found.
