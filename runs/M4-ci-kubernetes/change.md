# M4 Kubernetes manifest for modern, and proof that the pipeline turns red

## Goal
`modern/` has a Kubernetes manifest that restarts it when it starts before its database, and a gate checks that manifest. We have also seen the security scan fail on a planted vulnerability.

The workflow, the scan, coverage and the web gate are already on `main`, so the manifest is the only product change. Of "Left for M4", the `web/` gate and the `API_URL` tests are done (`apiUrl.test.ts`); the restart policy is AC-1.

## Decisions
- **The manifest is `modern/k8s/gps.yaml`, not `k8s/gps.yaml`.** The gate builds with `modern/` as its Docker context, so a test can't see the root folder. The other way is a human change to `gates.json` (`--build-context`). The orchestrator corrects the layout in `docs/architecture.md`.
- **One Deployment (one replica) and one ClusterIP Service.** The database is outside the manifest, and so is its schema: apply `modern/db/schema.sql` first, because the app doesn't create it.
- **Database settings come from a Secret, `gps-db`, that a person creates.** Without it the pod doesn't start. With plain defaults the app would silently try `localhost` with `gps`/`gps`.
- **Startup and readiness use `/health`; liveness only opens a TCP connection to 8080** (changed after review 1; the approved plan had `/health` for all three). `/health` shares the request threads with the API, so during a database outage under load it times out, and an HTTP liveness check would kill an app that recovers by itself. The cost: a process that accepts connections but answers nothing is not restarted.
- **`compose.yml` doesn't change.** It already waits for a healthy database.

## Out of scope
Ingress, TLS, NetworkPolicy, login, registry, autoscaling, a database in the cluster, the map in the cluster, CORS settings, `/health`, `compose.yml`, protected files

## Acceptance criteria
- **AC-1** If the app exits, for example because its database isn't there yet, then the manifest shall have Kubernetes restart it, with no limit on attempts.
- **AC-2** While the app is starting, the manifest shall hold back traffic and the liveness check until `/health` on port 8080 answers.
- **AC-3** If the database host, user or password is missing from the Secret, then the manifest shall stop the container from starting; it shall contain no credential.
- **AC-4** The manifest shall run the app as a numeric non-root user, with a read-only root filesystem, a writable `/tmp`, no added privileges and a memory limit.
- **AC-5** The manifest shall keep the image's start command, which sets UTC, and shall not let Kubernetes inject service variables such as `DB_PORT`.
- **AC-6** When a client calls the Service on port 8080, the manifest shall route the call to the app's pods.

## Evidence
| AC | Test |
|---|---|
| AC-1 | `KubernetesManifestTest.the_app_is_always_restarted` |
| AC-2 | `KubernetesManifestTest.probes_wait_for_health` |
| AC-3 | `KubernetesManifestTest.database_settings_come_from_a_required_secret`, `KubernetesManifestTest.no_credentials_in_the_manifest` |
| AC-4 | `KubernetesManifestTest.the_container_is_locked_down` |
| AC-5 | `KubernetesManifestTest.the_image_command_is_kept`, `KubernetesManifestTest.service_variables_are_off` |
| AC-6 | `KubernetesManifestTest.the_service_reaches_the_pods` |

**What the gates don't prove.** The tests read the manifest; no cluster has run it. Until one has, say "checked, not deployed". These checks are not criteria. The orchestrator runs H-1 to H-3 and brings the output to the merge checkpoint:
- **H-1, pod limits in Docker.** Run the image with the manifest's settings (`--read-only --tmpfs /tmp --user 10001:10001 --cap-drop ALL --security-opt no-new-privileges --memory 1g`) on the compose network against `modern-db`, on a spare local port. The parity suite passes there. With an unreachable `DB_HOST`, the container exits with an error, which is what AC-1 relies on.
- **H-2, valid Kubernetes.** kubeconform in Docker, pinned by digest, with `-strict`: no errors. It catches misspelled fields that the tests don't look at.
- **H-3, planted vulnerability.** First, `node scripts/security.mjs` passes on the branch. Then, in a copy outside the repo, add `log4j-core` 2.14.1 (CVE-2021-44228) to `modern/pom.xml` and run it again: it exits 1 and names that CVE for both the repository and the image. Don't plant the old commons-io: `DependencyTest` would stop the image build first, so the scan would be red for the wrong reason.
- **H-4, GitHub (human, after the merge).** Push `main` and see `gates`, `trivy` and the three `codeql` jobs pass. Then open a throwaway pull request with the H-3 plant, see `trivy` fail, and close it. CodeQL runs only there. **The exit condition of M4 is met at H-4, not at the merge.**
- **H-5, a cluster (human, optional).** Turn on Kubernetes in Rancher Desktop, build `gps-modern:1.0.0`, create the Secret, apply, port-forward, and run the parity suite.

## Work packages
| Package | Agent | Wave | Owns | Work |
|---|---|---|---|---|
| T1 | test-writer | 1 | `modern/src/test/java/com/example/gps/KubernetesManifestTest.java` | Tests for AC-1 to AC-6 |
| T2 | implementer | 2 | `modern/k8s/`, `modern/Dockerfile` | The manifest, and its copy into the build |

**Shared by T1 and T2.** The file is `k8s/gps.yaml`, relative to `modern/`, which is also the tests' working directory. It holds two documents, a `Deployment` and a `Service`, both named `gps-modern`, with one container named `app`. The Secret is `gps-db`, with keys `host`, `user` and `password`, read as `DB_HOST`, `DB_USER` and `DB_PASSWORD`.

**T1.** Plain JUnit, no Spring context. Parse with SnakeYAML's `SafeConstructor`; it is already on the classpath through Spring Boot, so `pom.xml` doesn't change. A missing file is a failure, never a skip. Also check:
- AC-1: the kind is `Deployment`, and `restartPolicy` is absent or `Always`.
- AC-2: startup and readiness probes are HTTP on `/health`, liveness is a TCP check, and all resolve to port 8080. The startup probe allows at least 60 seconds, as compose does.
- AC-3: all three variables use `secretKeyRef`, and none is `optional: true`. No `Secret` document, and no literal value for them.
- AC-4: `runAsNonRoot`, a `runAsUser` above 0, `allowPrivilegeEscalation: false`, all capabilities dropped, not privileged, and `/tmp` mounted from an `emptyDir`.
- AC-5: no `command` or `args`; `enableServiceLinks: false`. AC-6: the selector matches the pod labels, and the target port resolves to 8080.

**T2.**
- `Dockerfile`: `COPY k8s k8s` in the `sources` stage only. The final image doesn't change.
- Image `gps-modern:1.0.0`, `imagePullPolicy: IfNotPresent`. User and group 10001: the image's `USER gps` is a name, and Kubernetes can't confirm that a name isn't root.
- `automountServiceAccountToken: false`, seccomp `RuntimeDefault`. Requests: 250m CPU and 1Gi memory; limit: 1Gi memory. No CPU limit, which would slow the start.
- A short comment at the top: apply the schema, create the Secret (placeholders only), build the image, apply. Never run `kubectl apply`.
- Done when `docker build modern` passes and `node scripts/security.mjs` reports nothing for the manifest. Fix a finding; don't add an ignore file.

## Behaviour differences
None. The app's code and image don't change, so nothing for `docs/differences.md`.

## Risks and assumptions
- **Readiness doesn't see a database outage.** At low load the pod stays ready and the API answers 500 after about 10 seconds, as it does today. From about 20 requests a second, `/health` times out too and the pod is taken out of the Service until the threads free up.
- **The TCP liveness check has a limit.** With the database down and 200 requests a second that ignored readiness, connections timed out after about 40 s. With readiness stopping traffic it would take an estimated 500 a second or more.
- **The database connection sets no `sslmode`** (unchanged URL). With a database across a real network, require TLS.
- **The API has no login** (existing behaviour) and there is no NetworkPolicy, so any pod that reaches the Service can change data.
- **1Gi of memory is a guess.** H-1 runs the parity suite under it, which is not a load test.
- **Each replica can open 20 database connections.** Check the database's limit before adding replicas.
- **CI can turn red with no code change**, from a new CVE or a Docker Hub limit. Base images aren't pinned. Read the log before blaming the change.
- **CI doesn't check acceptance evidence.** `runs/.active` isn't committed, so those two gates pass there without checking anything. They count only in the local run before the merge.
- **For the human, in protected files; nothing here depends on them.** The security scan runs twice in CI (the `gates` and `trivy` jobs). It costs time, but `trivy` gives the red signal its own name, so I would keep it.
