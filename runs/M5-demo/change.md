# M5 Demo: side-by-side page, workflow metrics, 10-minute script

## Goal
One address, `http://localhost:5173/?view=compare`, shows the legacy and modern apps next to each other with the same vehicles moving. A script and a metrics page, both based on recorded facts, let Marcelo present it in 10 minutes.

## Decisions
- **The page is two frames of the map we already have**: `/?app=legacy` and `/?app=modern`. The API client, polling, CORS and both backends don't change. If one app stops, the other frame keeps working.
- **It doesn't show legacy under a "Modern" heading when the modern address is missing or the same text.** (Two spellings of one address would pass the check.) Today `?app=modern` falls back to legacy silently when the modern address wasn't built in. The comparison page shows an error instead.
- **The page doesn't claim that the apps are equal.** The parity suite proves that; the page only lets people see both.
- **Documents are orchestrator work**, outside the criteria.

## Out of scope
Backends, CORS, simulator behaviour, offline map tiles, synchronised zoom or selection, metrics inside the web page, protected files

## Acceptance criteria
- **AC-1** When the page opens with `?view=compare`, the web app shall show two frames, headed "Legacy" and "Modern", each with its app's address, that load the map for that app.
- **AC-2** When `view` is missing or has any other value, the web app shall show the single map, as it does now.
- **AC-3** If the modern address is missing, empty or the same as the legacy one, then the comparison page shall show an error in place of the modern frame, and keep the legacy frame.

## Evidence
| AC | Test |
|---|---|
| AC-1 | `Web.compare_shows_one_frame_per_app`, `Web.compare_frames_open_the_single_map_of_their_app` |
| AC-2 | `Web.only_view_compare_opens_the_comparison`, `Web.api_url_is_legacy_by_default`, `Web.api_url_follows_app_modern_in_the_page_address` |
| AC-3 | `Web.compare_without_a_modern_address_shows_an_error` |

**What the gates don't prove.** The tests check the HTML, not a browser. Before the merge request:
- **H-1, orchestrator.** `docker compose up --build -d`: both APIs list the three simulator vehicles with the same latest positions, and the page answers 200 without `X-Frame-Options` or a `frame-ancestors` policy.
- **H-2, in a browser (human, unless the orchestrator has one).** Both maps move. After `docker compose stop legacy`, only the left frame says "API offline"; after `docker compose start legacy`, it recovers.

## Work packages
| Package | Agent | Wave | Owns | Work |
|---|---|---|---|---|
| T1 | test-writer | 1 | `web/src/test/compare.test.tsx` | Tests for AC-1 to AC-3 |
| T2 | implementer | 2 | `web/src/components/SideBySide.tsx`, `web/src/lib/view.ts`, `web/src/lib/api.ts`, `web/src/main.tsx`, `web/src/index.css`, `compose.yml` | The comparison page |

**Shared by T1 and T2**
- `web/src/lib/view.ts`: `isCompareView(search: string): boolean`. True only when `view` is exactly `compare`.
- `web/src/components/SideBySide.tsx`: `export function SideBySide(props: { legacyUrl: string; modernUrl: string | undefined })`. It doesn't import `App`, Leaflet or `api.ts`, so tests can render it without a browser.
- Frames: `<iframe title="Legacy" src="/?app=legacy">` and `<iframe title="Modern" src="/?app=modern">`. Each has an `<h2>` with the same name, and its address as text. The error has `role="alert"` and names `VITE_MODERN_API_URL`.

**T1.** Vitest with `renderToStaticMarkup` from `react-dom/server`, already installed; no new dependency. Use top-level `it('Web.…')`, as in `apiUrl.test.ts`, because a `describe` changes the name the gate reads. Use made-up addresses. Pass each frame's query through `isCompareView` (must be false, or the page would nest itself) and `chooseApi` (must give the right address). For AC-3, cover `undefined`, `''` and an address equal to legacy. The tests fail until T2 is done.

**T2.**
- `api.ts`: export `LEGACY_URL` and `MODERN_URL`, and build `API_URL` from them. Same values and fallback; existing tests pass unchanged.
- `main.tsx`: render `SideBySide` when `isCompareView(location.search)`, otherwise `App`.
- `index.css`: two equal columns at full height, with small headings. Below about 900 px, stack them.
- `compose.yml`: add the new address to the comment on line 1. Nothing else.
- Done when `docker build --target reports --output type=local,dest=web/junit-reports web` passes.

## Documents (orchestrator, no package)
**1. `docs/demo-script.md`**: exact commands and addresses, a time for each part, and a fallback for each live step.

| Minutes | Part |
|---|---|
| 0 to 1 | What it is: a demonstration, built twice. Never "a real production system" |
| 1 to 3 | Comparison page; stop one app, and the other continues |
| 3 to 5 | Parity suite against both apps; what `docs/differences.md` is for |
| 5 to 7 | One migration decision in code: transactions and rollback |
| 7 to 9 | The workflow: roles, gates, one finding a reviewer caught, the metrics |
| 9 to 10 | Limits, and what comes next |

- Before the demo: build the images, start everything, check the map tiles (they need internet), record the backup video.
- Run `docker compose stop simulator` before the parity part. The simulator sends positions to every device it finds, including the suite's test devices, so it could make a test fail. Start it again afterwards.
- Say "not yet run" for: CI on GitHub (there is no remote), the Kubernetes manifest (no cluster) and WebLogic. "Checked locally" is accurate.

**2. `docs/workflow-metrics.md`**, by hand; `docs/metrics.md` stays generated. Every number names its source field in `runs/*/state.json` or its review file. Contents:
- Per run: cost, time, gate runs, review rounds, findings. Cost by agent and by model. Human wait, where recorded.
- **Not recorded:** H1, M0, M1 and M2 have no run (M1 and M2 have review files only). Also missing: gate durations, the status of each finding, and waits where `ask` wasn't used.
- **Misleading:** minutes include waiting for the human. Cost is an estimate at list prices, not a bill. Findings count once per round. Zero findings in M3a-java-21 means "not reviewed". "0 failed gate runs" covers only runs recorded while a run was active. Helper times in M3a-java-21-build look overstated. Review counts were typed by hand, and M3b and M3c don't match their files.
- No "time saved" or productivity figure: there is no baseline.

**3. After the close:** run `metrics.mjs` and `dashboard.mjs`, add the M5 row to the write-up, and commit, as after M4. Until then M5 reads "in progress".

**Do first:** `node scripts/run.mjs usage`. The scout didn't find this run's session in `runs/.sessions.json`. If it's missing, M5 closes with an unknown cost: report it, and don't edit the file by hand.

## Behaviour differences
None between legacy and modern, so nothing for `docs/differences.md`. People using the web app get one new address; existing ones don't change.

## Risks and assumptions
- **Rehearsals are Marcelo's.** M5 meets its exit condition after two, not at the merge.
- **Map tiles need internet.** Without it, the vehicles still move on a grey background. The video is the fallback.
- **Narrow screens.** On a laptop, each frame may be under 760 px, where the existing layout puts the list above the map. Assumed acceptable; check it in the rehearsal.
- **Editing devices during the demo.** A device added in one frame exists only in that app. That's correct, but explain it or avoid it.
- **Metrics gaps that need protected files (human, optional; nothing here depends on them):**
  - `scripts/gates.mjs`: save each gate's duration.
  - `scripts/run.mjs`: record findings with an id, reviewer and status; keep the history of reopened runs; tie sessions to runs.
  - `scripts/usage.mjs` and the dashboard: leave out idle time; show cost by model; show "not reviewed" instead of 0.
  - `gates.json`: check that `docs/metrics.md` is up to date.

  I would leave these until after the demo: changing how things are measured now would make M5 hard to compare with earlier runs.
