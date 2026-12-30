# Scout: CI and security (M4)

## Facts
- `.github/workflows/ci.yml`: triggers push/PR to main and a weekly cron (:4-8). Jobs: `gates` runs `node scripts/gates.mjs` (:14-24, needs no host tools beyond node 24 and docker); `trivy` runs `node scripts/security.mjs` (:26-34); `codeql` for java-kotlin, javascript-typescript, actions, build-mode none, `paths-ignore: [legacy]` (:36-55). Actions pinned to SHAs with version comments (:18-49). Permissions `contents: read` (:10-11).
- `gates.json:12-27`: phase 5. Due now: harness tests (:13), protected files (:14), disabled tests (:15), evidence (:16), legacy build (:19), parity vs legacy (:20), modern build and tests (:21), web build and tests (:22), architecture rules `docker build --target architecture modern` (:23), coverage threshold `--target coverage modern` (:24), parity vs modern (:25), security scan (:26). Parity vs reference is `until: 2` (:18) and uses `../marcelo-gps-demo` (dev machine only), so it is not due.
- `scripts/gates.mjs:10-45`: runs every due gate. A due gate with no command fails (:25). Deletes old report XML at start (:14, outside any try). Appends the result to the active run's state (:39-44).
- `scripts/checks.mjs`: `protectedFiles` :19-28 (diff against `merge-base main HEAD`, :10); `disabledTests` :31-35; `evidence` :57-71; `workPackages` :74-89.
- `scripts/security.mjs`: Trivy image pinned by digest (:13). Rules HIGH,CRITICAL, `--ignore-unfixed`, `--exit-code 1` (:14). Repo scan `fs --offline-scan`, skips legacy and target (:22). Modern image built with `--pull`, saved to a temp tar, scanned (:24-25).
- `scripts/parity.mjs:36-41`: writes `parity/junit-reports/<label>.xml`; needs BASE_URL (`parity/client.mjs:4`).
- `modern/pom.xml`: `coverage.minimum` 0.60 (:21). Coverage profile with JaCoCo 0.8.16 (:87-130), BUNDLE LINE check (:112-121). Surefire argLine `@{argLine} -Duser.timezone=UTC` (:81).
- `modern/Dockerfile`: `architecture` target runs `mvn -q test -Dtest=ArchitectureTest` (:8-9). `coverage` runs `mvn -B verify -Pcoverage` (:11-12). `reports` is `FROM scratch` with only the surefire XML (:18-19). Runtime stage runs as `USER gps` (:26, :28).
- `ArchitectureTest.java:17-37`: three ArchUnit rules over domain, service and web. The packages exist, so the rules are not vacuous.
- `web/Dockerfile:8-12`: check stage runs lint, `npm test -- --run`, build. `reports` copies `junit-reports/`. `web/vite.config.ts:10-11` writes the junit XML. Web tests: `web/src/test/{apiUrl,chooseApi}.test.ts`, `web/src/lib/{stale,time,trail}.test.ts`.
- `.claude/protected.json:4-6`: from phase 1, `.claude/`, `scripts/`, `tests/harness/`, `gates.json`, `CLAUDE.md`, `docs/constitution.md` and `.github/` are protected. From phase 4, `parity/` and `legacy/`.
- `.claude/roles.json:6-7`: test-writer may write `/src/test/`. Implementer may write `modern|web|simulator|k8s` and `compose.yml`, and is denied `/src/test/`.
- `.gitattributes:1`: `* text=auto eol=lf`. `.gitignore:11`: `runs/.active`.
- `compose.yml`: no `restart:` key on any service. Postgres and healthchecks at :4-8, :17-21, :23-28.
- Not found: a planted-vulnerability test, script or doc; any `k8s/` directory; a CI step that proves a gate goes red.

## Traps
1. CI's evidence and work-package gates are no-ops. `runs/.active` is gitignored (`.gitignore:11`), so on the runner `evidence` and `workPackages` return [] (`checks.mjs:58`, `:75`). A green CI says nothing about acceptance criteria.
2. The protected-files gate on a push to main compares HEAD with itself, so it checks nothing. Only PR diffs are checked (`checks.mjs:10`, `ci.yml:23`).
3. `.github/`, `scripts/` and `gates.json` are protected from phase 1 (`protected.json:5`). No agent can change ci.yml, security.mjs or the gate list. Such changes are human commits.
4. `web/src/lib/*.test.ts` match no test-writer rule and are not under the implementer's `/src/test/` deny (`roles.json:6-7`). An implementer may edit them.
5. The coverage comment says "63% when set" but the value is 0.60 (`pom.xml:21`). Which one is meant is not determined.
6. `--ignore-unfixed` (`security.mjs:14`): a planted CVE with no upstream fix stays green.
7. `--offline-scan` on the repo scan (`security.mjs:22`) may not resolve Maven parent or transitive dependencies. Deps with managed versions could be missed. Not verified.
8. The security scan runs twice on every push and PR: in the gates job (`gates.json:26`) and in the trivy job (`ci.yml:34`). Any change must touch both.
9. Base images are not pinned by digest: `modern/Dockerfile:1,21`, `web/Dockerfile:1,19`, `legacy/Dockerfile:1,7`, `compose.yml:5,18,35`. Trivy is pinned. `apt-get upgrade` (`modern/Dockerfile:24`) changes results without a code change.
10. The web-to-database ArchUnit rule forbids only `jakarta.persistence.EntityManager` (`ArchitectureTest.java:33-37`). A web class depending on a repository passes.
11. `modern/src/test/java8/RecordTimestamps.java` is outside any Maven source root, so it never runs.
12. `gates.mjs:14` unlinks report XML outside a try. A root-owned file from a `docker build --output` in a reused workspace would crash the gate script. Ownership of the buildx output was not verified. A fresh runner is unaffected.
13. Images are pulled anonymously from Docker Hub with no login step (postgres, maven, temurin, node, nginx, trivy). Rate limits are a possible flake. Not verified.
14. There is no cache step for the Trivy DB, so it is downloaded on every run. Whether `--offline-scan` needs a pre-downloaded DB is not determined.

## Unknowns
- Whether `main` is green in CI. No run logs in the repo.
- Whether the code meets the 0.60 coverage minimum and the ArchUnit rules. Nothing was run.
- Whether a clean main already has HIGH or CRITICAL findings with a fix (repo or image). Nothing was run.
- Whether the pinned SHAs match their version comments (`ci.yml:18-49`). Cannot check offline.
- Whether the `gates` job fits the 45-minute timeout (`ci.yml:16`) on a cold cache.
- Whether `typescript@^7` provides `tsc` for `npm run build` (`web/package.json:26`, `web/Dockerfile:9`).
- Whether legacy serves `/health` on 7001 (`compose.yml:15`). Not checked.
