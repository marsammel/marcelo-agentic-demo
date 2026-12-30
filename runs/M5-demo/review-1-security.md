blocker 0 · major 0 · minor 3

Security lens only. I found no security reason to stop the merge. No earlier `review-*.md` files exist for M5. I started no containers, and made only GET and HEAD requests to the running stack.

## Minor

**1. The "same address" check compares text only, so legacy can still appear under "Modern".**
- **Where:** `C:\Users\dev\Documents\GitHub\marcelo-java-modernization\web\src\components\SideBySide.tsx`, line 8 (`modernUrl === legacyUrl`).
- **What happens:** with legacy at `http://localhost:7001`, setting the modern address to `http://127.0.0.1:7001` passes the check. I evaluated the same expression in Node, and that address does reach the legacy app (200).
- **Why it's minor:** it needs a build mistake, `compose.yml` is correct, and the page prints the address under the heading. AC-3 is met as written, but the decision "It never shows legacy under a 'Modern' heading" claims more than the code does.
- **Trailing slash:** `http://localhost:7001/` also passes the check, but requests then go to `//api/devices`, which answers 404. That frame fails instead of showing legacy data.
- **Suggestion:** soften the wording in `change.md`. This isn't a legacy/modern difference, so `docs/differences.md` needs no line.

**2. A committed report contains a local user path.**
- **Where:** `C:\Users\dev\Documents\GitHub\marcelo-java-modernization\runs\M5-demo\scout-metrics.md`, line 56 (trap 18), which names the Windows user folder. The report also lists shortened session ids.
- **Context:** many earlier run files on `main` already contain such paths, and M2b's review reported it. There is no remote, so nothing is exposed today. Clean them all up together before the repository is published.

**3. The metrics page doesn't say what the three blockers were (accuracy, not security).**
- **Where:** `C:\Users\dev\Documents\GitHub\marcelo-java-modernization\docs\workflow-metrics.md`, "What review found that passing gates had not".
- **What happens:** the table shows 3 blockers for the second M3a run, but this section describes only the two majors. A reader is likely to ask about the blockers. They are in `runs/M3a-java-21-build/review-1.md` to `review-3.md`.

## What held up
- **Untrusted input:** `view` is only compared with a fixed word. `app` only chooses between two built-in addresses. Both frame addresses are fixed, same-origin strings, so a crafted link can't load another site or API. React escapes the displayed addresses, and `web/src` has no `innerHTML`, `postMessage` or `localStorage`.
- **Nesting:** the frame addresses don't contain `view=compare`, so the page can't load itself repeatedly.
- **Framing:** the page answers 200 without `X-Frame-Options` or a `Content-Security-Policy` header, as H-1 expects. This change doesn't touch the server configuration. The port is bound to `127.0.0.1` and the app has no login, so I don't count it as a finding.
- **CORS:** neither backend changed. Both answered a request from a made-up origin without `Access-Control-Allow-Origin`.
- **Error message:** it names a build variable and reveals nothing sensitive. The deployed bundle contains only the two localhost API addresses, the map tile address and library links.
- **Dependencies:** `package.json` and the lock file are unchanged. `npm audit` on a copy reports 0 vulnerabilities.
- **Containers:** the `compose.yml` change is one comment. Ports stay on `127.0.0.1`, and nginx still runs as user 101.
- **Secrets and personal data:** my pattern search of the diff found no secrets, IMEI-like numbers or email addresses. Test addresses use `.example.test`. `docs/dashboard.html`, which the demo shows on screen, contains no user paths, full session ids or name.
- **Protected files:** no change to `scripts/`, `.claude/`, `gates.json`, `parity/`, `legacy/` or `modern/`.
- **Claims in the documents:**
  - I recomputed the metrics page's costs, shares, session counts, gate runs, review counts, minutes and waits from `runs/*/state.json`, and they match.
  - The two quoted major findings match their review files.
  - The `log4j-core` claim is supported by `runs/M4-ci-kubernetes/review-2.md`, line 58, which read the log but didn't repeat the scan.
  - Both rollback snippets exist in the code.

## Not checked
- The page in a real browser (H-2), and whether the tests catch broken code. Those belong to the behaviour lens.
- The parity commands in the demo script. I didn't run them, because they write to the shared stack.
- Known vulnerabilities in the container images. I ran no image scan.
