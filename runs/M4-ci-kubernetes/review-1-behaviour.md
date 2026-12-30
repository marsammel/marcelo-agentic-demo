blocker 0 · major 1 · minor 5

Run M4-ci-kubernetes, lens behaviour, `main...HEAD` (HEAD 584e809).

## Major

**M1. Under load, a database outage makes the liveness probe kill the app, and the restart can only make the outage longer.**

Where: `C:\Users\dev\Documents\GitHub\marcelo-java-modernization\modern\k8s\gps.yaml`, `livenessProbe` (and `readinessProbe`). Both use `/health` with the default `timeoutSeconds: 1` and `failureThreshold: 3`.

Why it is wrong:
- `/health` doesn't touch the database, but it shares Tomcat's request threads with the API.
- With the database down, each API call holds a thread for 10 s (Hikari `connection-timeout`). By my arithmetic, about 20 requests/s fill Tomcat's default 200 threads. `/health` then queues for more than 1 s.
- Three misses in a row, about 30 s, and Kubernetes kills the container. The new one exits with code 1 because the database is still away, so the pod goes into CrashLoopBackOff.
- Kubernetes' documented backoff grows to 5 minutes, so after a long outage the API can stay down for minutes after the database is back. The process that was killed would have recovered by itself.
- `change.md` tells the human the opposite: "The pod stays ready and the API answers 500 after about 10 seconds, as it does today". That holds only at low load. Under load, readiness fails too, and with one replica the Service has no ready pod.

What I ran: the image with the manifest's limits, on my own network with my own Postgres. I called `/api/devices` at a steady rate and `/health` every 10 s with a 1 s timeout, as the liveness probe does.

| Database | Load | `/health` over 61 s |
|---|---|---|
| up | 30/s | 7 of 7 OK, at most 9 ms |
| `docker pause` | 5/s | 7 of 7 OK |
| `docker pause` | 30/s | first OK, then 6 timeouts in a row |
| `docker stop` | 30/s | first OK, then 6 timeouts in a row |

- After the stopped database came back, the same process answered 200 again, with no restart.
- Started with an unreachable `DB_HOST`, the container exits 1 after 11 s.
- Not run: the kill and the backoff themselves, because there is no cluster. They follow from the probe settings and Kubernetes' documented behaviour.

To reproduce: start the app against a database, `docker pause` the database, send 30 GET `/api/devices` per second, and time `/health` from t=11s.

It needs an outage and roughly 20 requests/s or more; below that it doesn't happen. A longer liveness timeout or threshold only delays it. `tcpSocket` for liveness would probably avoid it (not tested), but AC-2's test forbids that and the plan says all probes use `/health`. So the fix is a plan decision. If the human accepts it as is, correct the sentence in `change.md`.

## Minor

**m1. The 60 s startup allowance has almost no margin at the CPU the manifest reserves.** `gps.yaml`: `requests.cpu: 250m`, startup probe 30 × 2 s. Time to the first `/health` answer: 57 s with `--cpus 0.25`, 28 s with 0.5, 14 s with 1. There is no CPU limit, so this matters only on a busy node. There, a slightly slower CPU would be killed at every start and never come up. Raising `failureThreshold` (60, for example) costs nothing, and the test already accepts it.

**m2. An empty `host` in the Secret still falls back to `localhost`.** With `DB_HOST=` the app logs `Connection to localhost:5432 refused`. AC-3 says "missing", so it is met, but this is the silent fallback the plan wanted to avoid. An unset shell variable in the `--from-literal=host=` command would cause it. The app then exits and the log shows why. One line in the manifest's comment is enough.

**m3. The steps at the top of `gps.yaml` leave out two things.**
- The database must be named `gps`, and it must listen on 5432 because the manifest sets no `DB_PORT` (`application.yml`).
- Step 4 builds the image only on the local machine. A cluster that doesn't share that image store can't pull `gps-modern:1.0.0`, so the image must be loaded or pushed first.

**m4. Two broken manifests pass all 8 tests.**
- `spec.paused: true` on the Deployment: a new one never creates a pod.
- Memory limit `1Mi`: the JVM can't run in it.

Both are contrived, so I don't count this as "a test proves nothing". An assertion on `paused` and a minimum memory would close them.

**m5. The API's CORS origin stays `http://localhost:5173` in the cluster.** A web app on any other origin is refused. CORS is declared out of scope, so this is only a note for the manifest's comment.

Nothing here needs a line in `docs/differences.md`: the app's code doesn't change, and `COPY k8s k8s` is only in the `sources` stage.

## What held up

- **The tests catch real breakage.** I broke a copy of the manifest in 30 ways, outside the repo, and ran `KubernetesManifestTest` on each. 28 were caught, all but the two in m4. They covered every criterion: restart policy, kind, replicas, each probe removed or misdirected, a misspelt probe field, optional or wrong Secret keys, a literal password, each security setting, the `/tmp` mount, `command`, service links, and the Service's selector, ports and namespace. The unchanged manifest passes 8 of 8.
- **H-1, pod limits.** Parity passed 47 of 47 with a read-only root, tmpfs `/tmp`, user 10001, no capabilities, no-new-privileges and 1 GB. It was not OOM-killed. Tomcat writes only under `/tmp`.
- **AC-1's premise.** Exit code 1 with an unreachable database, not an OOM kill.
- **H-2, valid Kubernetes.** kubeconform `-strict`: 2 valid, 0 invalid. I used the `latest` tag, so the digest-pinned run is still yours to do.
- **AC-5.** The image's `CMD` still sets `-Duser.timezone=UTC`, and the manifest has no `command` or `args`.

**Not checked:** a real cluster, H-3 (planted vulnerability), H-4, and memory under sustained load.

There were no earlier `review-*.md` files when I started. `review-1-security.md` appeared while I worked; I haven't read it. I removed my containers and network, and left the compose stack alone. The `ghcr.io/yannh/kubeconform:latest` image is still in the local Docker store. The mutation script and the load script are in `C:\Users\dev\AppData\Local\Temp\claude\s\690798072933\scratchpad\mut\run.py` and `C:\Users\dev\AppData\Local\Temp\claude\s\690798072933\scratchpad\load.mjs`.
