# Scout: web, simulator, compose, CORS (M5 demo page)

## Facts

- **Backend choice** is one module-level constant, read once when the module loads from `location.search`. `app=modern` picks the modern address only if it is set; anything else picks legacy. `web/src/lib/api.ts:7-18`. Every API call uses it (`api.ts:67`). Tests: `web/src/test/chooseApi.test.ts`, `web/src/test/apiUrl.test.ts`.
- **Build-time config**: `VITE_API_URL` and `VITE_MODERN_API_URL` are read by Vite (`api.ts:16-17`). They are Dockerfile `ARG`s (`web/Dockerfile:15-17`) and set in `compose.yml:31`: legacy `http://localhost:7001`, modern `http://localhost:8080`. Changing them needs a rebuild.
- **Components**: `web/src/App.tsx` (single page, one API for everything). `components/DevicePanel.tsx` (create, edit, delete, select device). `components/FleetMap.tsx` (react-leaflet map, one `TileLayer`, `CircleMarker`s, one trail `Polyline`). `main.tsx` mounts `<App />`.
- **Polling**: positions every 2 s (`App.tsx:12`), devices every 5 s (`App.tsx:13`), trail every 2 s only when a device is selected (`App.tsx:21`, `trail.ts:39`). Backoff on failure: `time.ts:2-5`, max 30 s.
- **Offline banner**: shown when positions and devices both fail (`App.tsx:55,75`). Legend shows `latest.size`, poll rate and `API_URL` (`App.tsx:84`). No app name is shown.
- **Map tiles**: `https://{s}.tile.openstreetmap.org` (`FleetMap.tsx:36`). Needs internet.
- **Tests**: vitest, `stale.test.ts`, `time.test.ts`, `trail.test.ts`, `chooseApi.test.ts`, `apiUrl.test.ts`. `vite.config.ts:8-12` writes JUnit to `junit-reports/web.xml`. No component or browser test found.
- **Build and serving**: `web/Dockerfile`. Stages: `check` (lint, test, build, line 9), `build` (`npm run build`, line 17), final `nginxinc/nginx-unprivileged:alpine` serving `dist` on 8080 as user 101 (lines 19-22). No nginx config file found under `web/`, so the image uses nginx defaults. `compose.yml:32` maps `127.0.0.1:5173:8080`. `web` has no `environment:` and no healthcheck (`compose.yml:30-32`).
- **Simulator**: `simulator/simulator.mjs`. `--api` list (or env `API`) of base URLs (`:8`, `:11`). Creates the three fleet devices (Bus 101, Truck 7, Van 23) only if an app's list is empty at start (`:41`). Each tick moves one walker per device name and posts the same positions to every app (`:33,51-54`). Compose runs it against `http://legacy:7001,http://modern:8080` (`compose.yml:38`), with `depends_on` on both healthy (`:40`).
- **CORS, modern**: `gps.cors.origins: http://localhost:5173` (`modern/src/main/resources/application.yml:31-32`). Filter: `modern/src/main/java/com/example/gps/web/CorsFilter.java:31-35`, registered by `WebConfig.java:15-16`. Allowed methods `GET, POST, PUT, DELETE`, allowed header `content-type` (`CorsFilter.java:34-35`). Exact origin match, no credentials.
- **CORS, legacy**: `origins` init-param `http://localhost:5173` (`legacy/src/main/webapp/WEB-INF/web.xml:8-9`), filter in `legacy/src/main/java/com/example/gps/web/CorsFilter.java`. Same origin and methods.
- **Parity tests on CORS**: `parity/parity.test.mjs:273-292` (`Cors.*`), including `Cors.the_web_app_can_read_errors`.
- **Not found**: any nginx or reverse-proxy config that would make the two APIs same-origin. Any metrics or timing instrumentation in `web/src` (only `Date.now()` for the clock, `App.tsx:15,44`). Any `?app=` link, switcher or second map in `web/`. Any Dockerfile or compose file for the simulator beyond `compose.yml:34-40`.

## Traps

1. **One page cannot show both backends today.** `API_URL` is a single constant (`api.ts:14`). `App.tsx` and `DevicePanel` use the `api` object for everything. Two maps on one page would need two clients and two copies of the state.
2. **`?app=modern` is not reactive.** The choice is read at module load, so changing the query inside the page does nothing until reload (`api.ts:12-14`).
3. **Silent fallback to legacy.** If `VITE_MODERN_API_URL` is empty or missing, `?app=modern` shows legacy with no warning (`api.ts:9`, tested `chooseApi.test.ts:53-54`). The legend shows the URL, which is the only signal.
4. **Wrong default port.** If `VITE_API_URL` is unset at build time, legacy falls back to `http://localhost:5080` (`api.ts:16`). `compose.yml` sets 7001, so a build run without the build args points at a port nothing uses.
5. **CORS allows one origin only, on both apps.** `http://localhost:5173` (`application.yml:32`, `web.xml:9`). A side-by-side page served from another origin (another port, or a second host name) gets no `Access-Control-Allow-Origin` from either backend. The browser blocks it, and the app reports it as "API offline" (trap 6).
6. **Every fetch failure is "API offline".** Network errors, including CORS refusals, become `ApiError(0, 'API offline')` (`api.ts:71-72`). A CORS problem looks like a stopped backend.
7. **Error detail may be unreadable on legacy.** Tomcat's own error responses have no CORS headers, so the browser cannot read the body. `docs/differences.md:16`. `api.ts:74-82` then falls back to `statusText`. The error text will differ between the two apps in a browser. Not verified in a browser.
8. **Methods and headers are narrow.** Only `content-type` is allowed (`CorsFilter.java:35`). Any future header (e.g. `Authorization`, `Accept`) fails preflight on both apps.
9. **Build-time config is baked in.** The URLs in the bundle come from `ARG`s at image build (`web/Dockerfile:15-17`). Moving a backend port means rebuilding `web`, not restarting it.
10. **Map tiles need internet.** `FleetMap.tsx:36`. An offline rehearsal shows grey tiles.
11. **Simulator devices differ per app.** Each app assigns its own device ids. The simulator matches by name (`simulator.mjs:33,51`), so same-named devices get the same walker. A device created or deleted in one app only will be handled independently.
12. **Simulator seeds only an empty list.** `simulator.mjs:41`. A device deleted from one app is not re-created, and a device added by hand is not in the fleet list.
13. **Simulator sends the same `recordedAt` to both apps** (`simulator.mjs:32,48`). Positions are identical across apps, so a side-by-side view can't show a difference from the feed. Any difference must come from the backends.
14. **Simulator needs both apps up.** `compose.yml:40` waits for both healthchecks. Outside compose, the loop still runs; a failing app is reported per tick (`simulator.mjs:54-55`).
15. **Trail and selection are per page.** Selecting a device fetches only that device's trail (`trail.ts:34-42`). A selection deleted elsewhere is cleared (`App.tsx:39-41`).
16. **No nginx SPA fallback is configured.** Only `/` is needed (single `index.html`), so this is harmless today. Found by absence of a config file.

## Unknowns

- Whether a browser shows the legacy error `detail` (trap 7). Not run.
- Whether the rehearsal machine can reach OpenStreetMap tiles.
- How the parity suite's CORS checks cover the modern and legacy preflight for a second origin. Not checked beyond the names listed above.
- Whether `docs/architecture.md` or `backlog/` has a planned design for a side-by-side page. Not read; out of scope for this survey.
- Metric definitions for M5 ("collect all the metrics"). Not found in `web/`, `simulator/` or `compose.yml`.
