# Scout: web/ (M3d, map and simulator against both apps)

## Facts

- API base URL is one build-time constant: `export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:5080'` (`web/src/lib/api.ts:2-3`). Every request goes through `${API_URL}${path}` (`web/src/lib/api.ts:52`). Only the `api` object uses it (`web/src/lib/api.ts:72-82`).
- `App.tsx` uses one `api` client for devices (5 s poll), latest positions (2 s) and trails (2 s) (`web/src/App.tsx:12-21`). It shows `API_URL` in the offline banner (`web/src/App.tsx:75`).
- Vite config is only the React plugin. No `server.proxy`, no `envPrefix`, no `.env` file found under `web/` (`web/vite.config.ts:5-7`).
- Dockerfile: `ARG VITE_API_URL` (`web/Dockerfile:6`) is set before `npm run build` (`web/Dockerfile:7`). The runtime stage is `nginx:alpine` with the built `dist` copied to `/usr/share/nginx/html` (`web/Dockerfile:9-10`). No nginx config file is copied, so the image uses the nginx default (port 80, no SPA fallback, no runtime env substitution). Not found: any `nginx.conf` under `web/`.
- `compose.yml:30-32`: `web` builds `./web` with `args: { VITE_API_URL: "http://localhost:7001" }` and publishes `127.0.0.1:5173:80`. So the compose map talks to legacy only.
- Ports in compose: legacy `127.0.0.1:7001:7001` (`compose.yml:13`), modern `127.0.0.1:8080:8080` (`compose.yml:26`), map `127.0.0.1:5173:80` (`compose.yml:32`). Header comment lists the same URLs (`compose.yml:1`).
- Simulator: `simulator/simulator.mjs:3-4` documents `--api` taking a comma list. Default is `process.env.API ?? 'http://localhost:7001'` (`simulator/simulator.mjs:8`). Compose sets `API: "http://legacy:7001"` (`compose.yml:38`), so the in-network simulator feeds legacy only.
- CORS, legacy: `CorsFilter` reads the `origins` init-param (`legacy/src/main/java/com/example/gps/web/CorsFilter.java:23`). The value is hard-coded in `legacy/src/main/webapp/WEB-INF/web.xml:9` as `http://localhost:5173`, mapped to `/*` (`web.xml:12-15`). Allowed methods `GET, POST, PUT, DELETE`, headers `content-type` (`CorsFilter.java:34-35`).
- CORS, modern: `gps.cors.origins: http://localhost:5173` (`modern/src/main/resources/application.yml:30-32`) feeds `WebConfig.corsFilter` (`modern/src/main/java/com/example/gps/web/WebConfig.java:15-20`), registered at `HIGHEST_PRECEDENCE` on `/*`. Same header logic and same methods and headers as legacy (`modern/src/main/java/com/example/gps/web/CorsFilter.java:31-36`).
- Neither compose file nor any Dockerfile sets `GPS_CORS_ORIGINS` (checked `compose.yml`, `modern/Dockerfile`). Not found: any other CORS origin in the repo.
- Package scripts (`web/package.json:6-12`): `dev` vite, `build` `tsc -b && vite build`, `lint` oxlint, `preview`, `test` vitest. Dependencies include leaflet and react-leaflet (`web/package.json:13-18`).
- Tests: `web/src/lib/stale.test.ts`, `time.test.ts`, `trail.test.ts`. `trail.test.ts:2,85` imports `API_URL` and asserts the fetch URL is `${API_URL}/api/devices/${DEVICE}/positions?limit=50`, with fetch mocked.
- Gates: `gates.json:13-25` runs no web command. Gates build `legacy` and `modern` with compose and run `scripts/parity.mjs` against :7001 and :8080. Not found: any gate that runs `npm`, `vitest`, `oxlint`, `tsc` or builds `web/`. `web/` is built only by `docker compose up --build`.
- `web/tsconfig.app.json:25` includes `src` only, with `noUnusedLocals` and `noUnusedParameters` (`:20-21`). `tsc -b` in `build` therefore checks test files too, since they live under `src`.
- Docs: `docs/architecture.md:14-18` diagram shows map to legacy :7001 and modern :8080, and the .NET reference at :5080. `docs/mac-setup.md:17-19` shows the parity call and the map on :5173.

## Traps

1. **One bundle, one backend.** `VITE_API_URL` is baked in at build time (`web/Dockerfile:6-7`). The compose `web` service points only at legacy (`compose.yml:31`). Changing the target needs a rebuild of the `web` image. Nothing switches at runtime.
2. **Silent fallback to :5080.** If the build arg is empty or unset, `import.meta.env.VITE_API_URL` is undefined and `api.ts:3` falls back to `http://localhost:5080`, which is the .NET reference port, not either Java app. Nothing fails at build time. (Vite inlining behaviour inferred, not run.)
3. **The banner hides the wrong URL.** `App.tsx:75` shows `API_URL` only when both positions and devices fail. A map that points at the wrong backend looks normal while it is up.
4. **CORS origin is a single string in three places.** `web.xml:9` (legacy, hard-coded), `application.yml:32` (modern, property), and the compose file (no override). Adding a second map origin means editing both files, and the modern value has no env override in compose. Any origin not listed gets no `Access-Control-Allow-Origin`, so the browser blocks it silently at the fetch level.
5. **Both apps have the same CORS rule today.** Only `http://localhost:5173` is allowed on each. A map on 5173 is accepted by both backends, so the same map origin works for either backend. This holds only as long as both lists stay equal.
6. **Error responses differ in CORS headers.** `docs/differences.md:16` says Tomcat's own errors in legacy carry no `Vary` or CORS headers, so the browser cannot read the error `detail` from them. Modern differs. The map's `request()` reads `detail` on non-OK responses (`api.ts:59-67`). An error on legacy can show as a generic "API offline" or statusText rather than the body. Not verified in a browser.
7. **Preflight answered only when the origin matches.** Both filters set the 204 preflight response only when `Origin` is in the list and `Access-Control-Request-Method` is present (`legacy CorsFilter.java:31-35`, `modern CorsFilter.java:31-35`). Other origins fall through to the app.
8. **Fetch failure is reported as offline.** `api.ts:52-58` maps any network error (including CORS rejection) to `ApiError(0, 'API offline')`. A CORS misconfiguration looks like the backend being down.
9. **Polling multiplies load.** Two backends means polling each one: positions every 2 s and trails every 2 s per selected device (`App.tsx:12-21`). Not measured.
10. **Simulator default and compose differ.** The simulator's default is :7001 (`simulator.mjs:8`), but compose sets `http://legacy:7001` (`compose.yml:38`). The in-network name `legacy` does not resolve from the host, and `localhost` does not resolve inside the container.
11. **No gate covers the web build or its tests.** `web/` tests, lint and type checks run only if someone runs them by hand (`gates.json:13-25`). A break in `web/` would not fail a gate.
12. **Modern trailing-slash and Tomcat URL differences** (`docs/differences.md:16`, `WebConfig.java:22-26`) do not touch the web client's paths, which have no trailing slash. Noted only.

## Unknowns

- Whether the map renders correctly in a browser against either backend. Not run. `docs/reviews/M2-review-1.md:55` says the reviewer did not open the map in a browser.
- Whether the parity suite's CORS checks (`parity/parity.test.mjs`, referenced in `docs/reviews/M1-review-1.md:21-25` as lines 247-256) cover error responses. Not read.
- Whether `web/` tests pass today. Not run. Only `package.json` and the test files were read.
- Whether nginx's default config in `nginx:alpine` is what the map uses (no config copied; assumed from the Dockerfile).
- Whether the Vite dev server default port (5173) is used anywhere. `vite.config.ts` does not set one; `docs/mac-setup.md:19` uses 5173 for the compose map.
- What "both apps" means for the map UI: whether two devices with the same id can exist across backends. Not found in code; the app keys everything by `deviceId`.
- Whether `commons-io` appears in `web/`. Not found: `web/package.json` has no Java dependencies; the Java side is outside this scout's area.
