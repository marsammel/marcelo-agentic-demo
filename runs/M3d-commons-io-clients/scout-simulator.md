# Scout: simulator and its surroundings (M3d)

## Facts
- Target URL: `--api` flag, else env `API`, else `http://localhost:7001`. Comma list allowed, trailing `/` stripped. `simulator/simulator.mjs:3-4, 8, 11`
- Other args: `--interval` (seconds, min 0.5), `--speedup` (default 10). `simulator/simulator.mjs:9, 11, 22`
- Requests per loop: `GET /api/devices`; if an app has no devices, `POST /api/devices` for Bus 101, Truck 7, Van 23 (once per app). Then `POST /api/ingest/positions` in batches of 100 with `deviceId, lat, lng, speedKmh, heading, recordedAt`. Reads `accepted` from the reply. `simulator/simulator.mjs:27, 35, 39-42`
- Two servers: yes, the flag takes a list. Each app is polled and reported separately. `simulator/simulator.mjs:49-54`
- compose: service `simulator` runs `node /simulator/simulator.mjs` with no args, `API: http://legacy:7001`, depends only on `legacy` being healthy, no restart policy. Compose feeds legacy only. `compose.yml:34-40`
- `.vscode/tasks.json:57-60` has "Demo: watch the simulator" (`docker compose logs -f simulator`). `scripts/` does not run the simulator. `scripts/checks.mjs:86` lists `simulator/` as a product path.
- Databases: separate. `legacy-db` and `modern-db` are two Postgres containers, each with its schema from `legacy/db/schema.sql` and `modern/db/schema.sql`. `compose.yml:4-21`, `modern/src/main/resources/application.yml:3`, `legacy/server/wildfly/configure.cli:6`.
- Web: one constant `API_URL`, from `VITE_API_URL`, fallback `http://localhost:5080`. `web/src/lib/api.ts:2-3`. Build arg set to `http://localhost:7001`. `compose.yml:31`, `web/Dockerfile:6`.
- CORS: modern and legacy allow only `http://localhost:5173`. `modern/src/main/resources/application.yml:32`, `legacy/src/main/webapp/WEB-INF/web.xml:9`.
- Docs: `README.md:29-30` says "For now the map and the simulator use legacy only." `docs/architecture.md:8-16` shows simulator, web and parity feeding both apps. `backlog/M3-migration.md:10` is the M3d row.
- Tests: no test references `simulator/`, `compose.yml` or the simulator's CLI. Gate "harness tests" runs `tests/harness/*.test.mjs` only (`gates.json:13`). Web has `web/src/lib/{stale,time,trail}.test.ts` (vitest, `web/package.json:11`), not in any gate. `trail.test.ts:2, 85` imports `API_URL`. Parity tests use the `accepted` key (`parity/parity.test.mjs:198, 216`) but never run the simulator.
- Roles: the file is `.claude/roles.json`, not `.claude/hooks/roles.json` (the second does not exist). Guard reads it at `.claude/hooks/guard.mjs:59`.
  - implementer: writes `^(modern|web|simulator|k8s)/` and `^compose\.yml$`; denies only `/src/test/` (`.claude/roles.json:7`).
  - test-writer: writes only `/src/test/` (`.claude/roles.json:6`).
  - orchestrator (main session while a run is active): `^runs/`, `^docs/`, `^backlog/`, `^readme\.md$` (`.claude/roles.json:3`).
  - scout: `runs/<id>/scout-*.md` only. reviewer: nothing.
  - Protected from phase 1: `scripts/`, `tests/harness/`, `.claude/`, `gates.json` (`.claude/protected.json:4-5`). Protected from phase 4: `legacy/`, `parity/` (`.claude/protected.json:9-15`).
  - Not protected: `simulator/`, `web/`, `compose.yml`.

## Traps
1. `API` env is read only as the default; `--api` overrides it silently. `simulator/simulator.mjs:8`
2. Compose feeds legacy only, and nothing in compose starts the simulator against modern. The simulator has no restart policy. `compose.yml:34-40`
3. `web/src/lib/api.ts:3` falls back to port 5080 (the .NET reference), not 7001, when `VITE_API_URL` is unset (for example `npm run dev`).
4. `API_URL` is a single string, so the map cannot read both apps at once. `web/src/lib/api.ts:2`
5. `interval` and `speedup` are not validated. `+o.interval` on a non-number is NaN, and `Math.max(0.5, NaN)` is NaN, so the loop has no delay. A NaN `speedup` makes positions NaN. `simulator/simulator.mjs:9, 11, 22`
6. Walkers and fleet are matched by exact device name (case-sensitive). `deviceId` is each app's own id, so the same vehicle is linked across apps only by name. `simulator/simulator.mjs:33, 50-51`
7. Fleet devices are created only when the list is empty, once per app, and created without IMEI. `simulator/simulator.mjs:40-42`
8. One `recordedAt` per loop, shared by both apps. `simulator/simulator.mjs:48, 33`
9. An app that fails is logged and skipped; the others still get data. Nothing fails the process, and there is no retry. `simulator/simulator.mjs:49-55`
10. The `accepted` key is read without a check. The key exists in both apps (`legacy/src/main/java/com/example/gps/web/PositionResource.java:147`, `modern/src/main/java/com/example/gps/web/PositionResource.java:147`), but `docs/architecture.md:64` does not name it. `simulator/simulator.mjs:35`
11. `docs/architecture.md:14-16` describes the target, while `README.md:30` describes the current state (legacy only). Both are true for different points in time.
12. Browser calls need origin `http://localhost:5173` on both apps (CORS). Any other web origin will be refused. `modern/src/main/resources/application.yml:32`
13. `VITE_API_URL` is baked at build time (`web/Dockerfile:6`). Changing it needs a rebuild, not a restart.
14. No test covers the simulator or the compose wiring, and the web tests are not run by any gate. `gates.json:13`, `web/package.json:11`
15. Implementers may edit web tests: the role deny is `/src/test/`, and web tests sit in `web/src/lib/`. `.claude/roles.json:7`

## Unknowns
- Whether the modern app gives the same `accepted` count and the same 200 batch reply as legacy under the simulator (no test runs the simulator against it).
- Whether the web map renders correctly when pointed at 8080 (not run here).
- Whether the modern app returns GUID device ids the simulator can use (`docs/architecture.md:72` mentions GUIDs; not verified at runtime).
- Whether `legacy/pom.xml` commons-io 2.11.0 (`legacy/pom.xml:26-28`) is in scope for M3d: it sits under the protected `legacy/` area from phase 4.
