blocker 0 · major 0 · minor 5

Run M4-ci-kubernetes, round 2, both lenses, `main...HEAD` (HEAD d07b2c0). The round-1 major is fixed. I found no reason to stop the merge.

## Minor

**m1. Step 3 in the manifest header now tells the operator to create the Secret "with placeholders only".**
- **Where:** `C:\Users\dev\Documents\GitHub\marcelo-java-modernization\modern\k8s\gps.yaml`, step 3 of the header comment. The round-1 fix introduced this; the old text said "with the real values (placeholders below)".
- **Impact:** taken literally, the Secret holds placeholders, and the app exits and restarts until someone corrects it.
- **Fix:** say "with the real values". Also say to keep the env file outside the repo, because `.gitignore` covers only `.env` and `.env.*`, so a file called `gps-db.env` could be committed.
- **Not run:** as far as I know, `--from-env-file` keeps quotes as part of the value, so `password="x"` would include them. The guard blocks `kubectl create`, even as a dry run, so I couldn't check. If you confirm it, add "no quotes" to the comment.

**m2. `change.md` contradicts itself on liveness.**
- **Where:** `C:\Users\dev\Documents\GitHub\marcelo-java-modernization\runs\M4-ci-kubernetes\change.md`. The T1 section, AC-2 bullet, still says "startup, readiness and liveness probes are all HTTP on `/health`".
- **Impact:** the Decisions section, the manifest and the test all say TCP. The human reads this file at the merge.

**m3. TCP liveness has a limit that nobody has written down.**
- **What I saw:** with the database paused and 200 requests/s, the TCP connection also timed out, from t=41s, at about 9,300 requests in flight. It failed in 5 of the 6 checks from then on, including three in a row, which is enough for a restart. The likely cause is Tomcat's default limit of 8,192 connections; I didn't confirm that.
- **Why it is minor:** my load ignored readiness. In a cluster, readiness fails after about 15 s and new traffic stops. At 200/s that is roughly 3,000 requests, well below the limit. By that arithmetic it takes about 500 requests/s or more.
- **Fix:** one clause in the `change.md` risks. The app doesn't change, so `docs/differences.md` needs nothing.

**m4. The credential check accepts an all-capitals password.**
- **Where:** `C:\Users\dev\Documents\GitHub\marcelo-java-modernization\modern\src\test\java\com\example\gps\KubernetesManifestTest.java`, `assertOnlyPlaceholders`.
- **What I ran:** an annotation `password: HUNTER` passes all 8 tests, because `[A-Z][A-Z_-]+` is meant to allow `CHANGE_ME`. It is contrived, and the manifest holds no credential today. Listing the allowed words would close it.

**m5. `docs/architecture.md` still shows `k8s/` at the repo root.** `change.md` says the orchestrator corrects this, but the diff doesn't include it. Do it before the close.

**Still open from round 1, both contrived:** no test rejects `paused: true` or a `1Mi` memory limit (round-1 m4). I didn't re-run those two; the diff adds no check for either.

## Round-1 fixes

| Round-1 finding | Result |
|---|---|
| M1, liveness kills a recovering app | Fixed; table below |
| m1, 60 s startup allowance | Fixed: now 120 s. The test still rejects 58 s |
| m2, m3, m5, header comment gaps | Added: empty host, database name and port, image loading, CORS |
| Security M-1, credential patterns | Fixed, except m4 above |
| Security M-2, password on the command line | Fixed, but the new wording caused m1 above |
| Security M-3 and M-4, `sslmode`, no login or NetworkPolicy | Now in the `change.md` risks |

**The M1 fix, measured.** I ran the image with the manifest's limits against my own Postgres, connecting from inside the Docker network so that Docker's port proxy couldn't fake a success.

| Database | Load | TCP check | `/health`, 1 s timeout |
|---|---|---|---|
| up | 30/s | 2 of 2 OK | 2 of 2 OK |
| paused, 91 s | 30/s | 10 of 10 OK, at most 15 ms | first OK, then 9 timeouts |

After I resumed the database, the same process answered 200 again, with no restart and no OOM kill. That includes the 200/s run in m3.

## What held up
- **The changed tests catch breakage.** I made 18 edits to a copy of the manifest outside the repo:
  - 16 were caught: liveness as HTTP, as exec, on the wrong port, with a host, or removed; startup or readiness as TCP; a startup allowance that is too short; and passwords or users in comments, annotations, block text and JSON.
  - 2 passed: the capitals case in m4, and liveness using the port's name, which is valid.
  - The unchanged manifest passes 8 of 8.
- **Valid Kubernetes:** kubeconform v0.7.0 with `-strict` reports 2 valid, 0 invalid. I used the tag, not a digest, so H-2 as written still needs its pinned run.
- **Scope of the fixes:** they touch only the manifest, its test and the run's records.
- **Gates:** `state.json` records a pass at 18:28 UTC, after the fix commit.
- **H-3:** the log in the scratchpad (`h3.log`) ends in FAIL for both the repository and the image. The part I read names CVE-2021-44228 for `app.jar`. I read the log; I didn't repeat the run.

**Not checked:** a real cluster, actual kubelet restarts, H-4, and parity under the pod limits (round 1 ran that, and the image's code hasn't changed since).

I removed my containers, network and volume. The compose stack was left alone and the working tree is clean. My scripts are `C:\Users\dev\AppData\Local\Temp\claude\s\690798072933\scratchpad\r2\mut.py` and `C:\Users\dev\AppData\Local\Temp\claude\s\690798072933\scratchpad\r2\tcp.mjs`.
