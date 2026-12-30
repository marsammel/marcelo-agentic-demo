blocker 0 · major 0 · minor 4

Run M5-demo, lens behaviour, `main...HEAD` (HEAD 3b1c9ba). I found no reason to stop the merge. Everything below was run unless it says otherwise.

## Minor

**1. While legacy is stopped, the modern map updates less often, and the demo script doesn't say so.**
- **Where:** `C:\Users\dev\Documents\GitHub\marcelo-java-modernization\docs\demo-script.md`, row "1 to 3".
- **What happens:** the simulator waits for both apps in each round. In a separate copy of the stack, I ran `docker compose stop legacy`. Rounds went from about every 2 s to every 5 to 6 s, and modern still received all 3 positions each round.
- **After `docker compose start legacy`:** legacy took about 18 s to answer again.
- **Why it matters:** this is the simulator, not the modern app, but the audience will see modern slow down just as legacy stops. The cause is `simulator/simulator.mjs`, which this change doesn't touch.
- **Suggestion:** add "Modern moves about every 5 s while legacy is down, because the simulator waits for both. Legacy needs about 20 s to come back."

**2. On a laptop-width window, vehicles can leave the visible map.**
- **Where:** `docs\demo-script.md`, line 8: "Both maps must show three moving vehicles".
- **What happens:** at 1440x900 each frame is about 720 px wide, so the device list sits above a map only 463 px high. The map opens at a fixed centre and zoom 12 and doesn't follow vehicles.
- **Evidence:** by my arithmetic, that shows about 8.5 km north and south of the centre, while the simulator lets vehicles go about 12 km out. At 800x900 I saw a marker half outside the left edge. At 1920x1080 the list sits beside a full-height map.
- **Context:** `change.md` already accepts the narrow layout, but not this effect.
- **Suggestion:** present at 1920 wide, or zoom out once in each frame.

**3. The metrics page shows 3 blockers but never says what they were.** The security review reported this too (its minor 3).
- **Where:** `C:\Users\dev\Documents\GitHub\marcelo-java-modernization\docs\workflow-metrics.md`, "What review found that passing gates had not".
- **What they were:** `runs/M3a-java-21-build/review-1.md` to `review-3.md` each have one. All three are Java 8 to 21 differences missing or misstated in `docs/differences.md`, such as sort order for some scripts and `?limit=` in some non-Latin digits. Each reviewer called the real impact close to nil.
- **Suggestion:** one line saying that, so "3 blockers" isn't misread in either direction.

**4. "Writing the code is the cheap part" is stronger than its data.**
- **Where:** `docs\workflow-metrics.md`, the line after the agent table.
- **Why:** the implementer's 2% covers only its own sessions. The table leaves out M2b and the first M3a run ($5.16), which have no cost by agent. In the second M3a run, the only sessions are orchestrator and reviewer, so any code written there is not under "implementer".
- **Suggestion:** "In these five runs, implementer sessions were 2% of the cost."

No line is needed in `docs/differences.md`: neither backend changes.

## What held up

**Tests**
- All 58 web tests pass in a copy outside the repo.
- I broke the code in 12 ways, one at a time, and a test caught every one:
  - each frame pointing to the wrong place, including a page that nests itself
  - each half of the missing-or-same address check
  - the wrong address shown, and the alert role removed
  - `view` accepting any value
  - `main.tsx` always or never showing the comparison, or passing the wrong modern address
  - `API_URL` ignoring `?app=modern`, and a changed default address

**The page in a real browser (headless Chrome, running stack, read only)**
- At 1440, 1920 and 800 px wide, both frames load, each names its own address, and each shows 3 vehicles.
- Positions changed between two samples 5 s apart and matched across the frames, apart from 1 px of layout.
- Below 900 px the frames stack as planned.
- **H-2, partly covered:** I blocked `localhost:7001` in the browser instead of stopping the container. Only the Legacy frame showed "API offline", Modern kept its 3 vehicles, and Legacy recovered when unblocked. A real `docker compose stop legacy` with the page open is still for the human.
- **H-1:** both APIs returned the same three vehicles, positions and timestamps. The page answers 200 without `X-Frame-Options` or a `Content-Security-Policy` header.

**Demo script**
- In the separate stack, with the simulator stopped first, the parity commands passed 47 of 47 on each app, in about 20 s each. That fits the 3 to 5 minute slot.
- The suite left only the three simulator devices behind, and the simulator resumed normally.
- Both rollback snippets exist in the code.
- The planted `log4j-core` claim is supported: a scan log in the session scratchpad names CVE-2021-44228 for the repository and the image, and ends in FAIL. I didn't repeat the scan.

**Metrics page**
- I recomputed costs, model and agent shares, session counts, minutes, waits, gate runs, review rounds and findings from `runs/*/state.json`. All match.
- "Several helpers start before the step that launched them" is true: three reviewer sessions in the second M3a run share one start time.

**Earlier review:** `review-1-security.md` appeared while I was working. Nothing has been fixed since, so there were no fixes to check.

## Not checked
- WebLogic, a Kubernetes cluster and GitHub CI. The script correctly says these haven't been run.
- `node scripts/doctor.mjs`: I read it but didn't run it.

## Side effects
- I didn't stop or change the `gps` stack. My own stack (`rev5`, ports 17001 and 18080) and its volumes are removed.
- I wrote nothing in the repo. Test copies, scripts and screenshots are in `C:\Users\dev\AppData\Local\Temp\claude\s\690798072933\scratchpad`.
- `guard.mjs` blocked one command: a `sed` edit of my own scratch script, which it misread as a repo path. I wrote a new script in the scratchpad instead.
