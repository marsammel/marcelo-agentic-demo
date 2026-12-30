# Scout: what modern/ needs to run on Kubernetes (M4)

Read only. Nothing was built, run or deployed. No cluster was checked.

## Facts

- **No `k8s/` directory exists.** Architecture says it holds the manifest for modern/ (`docs/architecture.md:10`). `scripts/checks.mjs:86` already lists `k8s` as product path. `scripts/doctor.mjs:32` checks `kubectl` for phase 5 only.
- **Config comes from env vars, with defaults.** `modern/src/main/resources/application.yml:3-5`: `jdbc:postgresql://${DB_HOST:localhost}:${DB_PORT:5432}/gps`, user `${DB_USER:gps}`, password `${DB_PASSWORD:gps}`.
- **Hikari pool:** min idle 2, max 20, connection timeout 10000 ms (`application.yml:6-9`). Per replica.
- **Schema is not managed by the app.** `ddl-auto: none` (`application.yml:13`). No Flyway or Liquibase in `modern/pom.xml:25-65`. `modern/db/schema.sql` is mounted into the DB container only by compose (`compose.yml:20`). Nothing in the repo applies it to a cluster DB.
- **Sequences:** `DEVICE_SEQ` and `GPS_POSITION_SEQ` (`schema.sql:1-2`) match `allocationSize = 1` (`modern/.../domain/Device.java:30`, `Position.java:43`).
- **Health:** `GET /health` returns a fixed `{"status":"ok"}` and does not touch the DB (`modern/src/main/java/com/example/gps/web/HealthResource.java:12-15`). The pom has no actuator (`modern/pom.xml:25-65`), so there are no separate liveness or readiness endpoints.
- **Port:** `EXPOSE 8080` (`modern/Dockerfile:29`). `server.port` is not set anywhere in `application.yml`.
- **Image:** `eclipse-temurin:21-jre`, `useradd --system gps`, `USER gps` (`Dockerfile:21,26,28`). Jar at `/app/app.jar`. `curl` is installed for the compose healthcheck (`Dockerfile:24`).
- **Start command:** `CMD ["java", "-Duser.timezone=UTC", "-jar", "/app/app.jar"]` (`Dockerfile:31`). No `-Xmx`, no `MaxRAMPercentage`, no memory or CPU settings in any file.
- **Compose health:** `curl -fs http://localhost:8080/health`, interval 3s, start_period 60s, retries 20 (`compose.yml:28`). No `restart:` key on any service.
- **Compose DB:** postgres:16-alpine, `POSTGRES_USER/PASSWORD: gps` (`compose.yml:17-19`). Marked "local demo only".
- **Transactions:** global rollback on all exceptions (`modern/.../GpsApplication.java:13`). Pessimistic write locks on device rows (`service/PositionService.java:114`, `service/DeviceService.java:49`). These need a real database: H2 is test-only (`modern/pom.xml:55-59`).
- **CORS:** allowed origin from `gps.cors.origins`, default `http://localhost:5173` (`application.yml:31-32`; `modern/.../web/WebConfig.java:15`). Compose does not override it. Allowed methods are `GET, POST, PUT, DELETE` and allowed header is `content-type` only (`modern/.../web/CorsFilter.java:34-35`). A non-matching origin gets no `Access-Control-Allow-Origin` header and no error (`CorsFilter.java:31`).
- **Web to modern:** `API_URL` is picked from `?app=modern` and `VITE_MODERN_API_URL`, falling back to `VITE_API_URL`, then `http://localhost:5080` (`web/src/lib/api.ts:7-18`). Both `VITE_*` values are build args, baked in at build time (`web/Dockerfile:15-17`; `compose.yml:31`). The nginx image copies only `dist`, with no proxy config (`web/Dockerfile:19-22`). So the browser calls modern directly, cross-origin.
- **Other settings:** trailing-slash handler (`WebConfig.java:23-26`). `open-in-view: false` (`application.yml:11`). Header limit 64KB (`application.yml:28`). Form-PUT filter and multipart disabled (`application.yml:18-23`). `/error` autoconfig excluded (`application.yml:25`).
- **Known outage behaviour (from a prior review, not re-run here):** with the DB down, `/health` stays 200 and the API answers 500 after about 10 s. Started with no DB, modern exits with code 1 (`runs/M3c-spring-boot/review-1-behaviour.md:60-61`). Backlog says the restart policy goes to M4 (`backlog/M3-migration.md:13`; `runs/M3d-commons-io-clients/change.md:11`).
- **Backlog:** M4 exit is "green pipeline; a planted vulnerability turns it red". Kubernetes is the first thing to cut if time runs short (`backlog/README.md:13,16`).

## Traps

1. `/health` is static. Liveness and readiness on it pass while the DB is down (`HealthResource.java:12-15`; `review-1-behaviour.md:60`).
2. Modern exits when it starts without a DB (`review-1-behaviour.md:61`). Without a restart policy in the manifest, a pod that starts before the DB stays down.
3. If `DB_HOST`, `DB_USER` or `DB_PASSWORD` is not set in the cluster, modern silently uses `localhost` with `gps`/`gps` (`application.yml:3-5`).
4. CORS origin defaults to `http://localhost:5173` (`application.yml:32`). Any other web origin is refused silently (`CorsFilter.java:31`). Overriding it needs `gps.cors.origins`, which no file sets for k8s.
5. `VITE_MODERN_API_URL` is baked into the web build (`web/Dockerfile:15-16`). Changing the modern address needs a rebuild of web, not a restart.
6. Nothing creates the schema. The DB must have `schema.sql` applied before modern starts (`application.yml:13`; `compose.yml:20`).
7. The timezone is set only in the image CMD (`Dockerfile:31`). Columns are `TIMESTAMP` with no time zone (`schema.sql:10,20-21`). An entrypoint or manifest that replaces CMD without `-Duser.timezone=UTC` changes stored times.
8. Sequence `INCREMENT` must stay 1 if the DB is created another way (`schema.sql:1-2` vs `allocationSize = 1`).
9. The JVM has no heap setting, so memory use depends on the container limit and JVM defaults (`Dockerfile:31`). Not measured.
10. The pool is 20 connections per replica (`application.yml:8`). Replicas multiply this against the DB's connection limit.
11. Compose's healthcheck needs `curl` in the image (`Dockerfile:24`). A k8s probe can use HTTP GET instead; the manifest must not assume `curl` is present.
12. Pessimistic locks (`PositionService.java:114`) need PostgreSQL-compatible locking. Tests use H2 (`pom.xml:55-59`), so a PostgreSQL-only path is not covered by them.
13. `web/` nginx has no config, so the browser must reach modern's address directly. A cluster-internal service name will not work from the browser (`web/Dockerfile:19-22`).
14. Header limit 64KB (`application.yml:28`). A proxy or ingress in front may cap headers lower. Not checked.

## Unknowns

- Target cluster, ingress, TLS, registry, image name and tag: none found in the repo.
- Whether the DB runs in the cluster or outside it, and who applies `schema.sql` there.
- Memory and CPU needs of modern, and the ones set on the pod: not measured, not in the repo.
- Whether modern can run with a read-only root filesystem. No write path was found in `src/main`. Embedded Tomcat's temp directory was not checked.
- Startup behaviour without a DB was not re-run. Only the prior review says exit code 1.
- Whether the simulator or parity suite should target the k8s address: not found.
- Whether `GPS_CORS_ORIGINS` is the intended override name in a manifest: relaxed binding is inferred from Spring Boot, not from this repo.
