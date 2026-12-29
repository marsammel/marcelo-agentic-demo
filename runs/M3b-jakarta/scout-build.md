# Scout: build and runtime for M3b (javax to jakarta)

## Facts
**Build (modern/pom.xml)**
- `pom.xml:17-22` the only Java EE API is `javax:javaee-api:8.0`, provided scope. No `jakarta.*` artifact anywhere.
- `pom.xml:11` `maven.compiler.release` 21. `pom.xml:44-90` no OpenRewrite plugin or rewrite dependency. No rewrite config under `modern/` (glob `modern/**/*`).
- `pom.xml:36-41` test-only `org.glassfish:javax.json:1.1.4`, comment says the server provides JSON-P.
- `pom.xml:24-28` `commons-io` 2.11.0, untouched by M3b (`runs/M3a-java-21-build/change.md:19`).
- `pom.xml:62` surefire `-Duser.timezone=UTC`. `pom.xml:66-88` copies PostgreSQL 42.2.30 to `target/server/postgresql.jar`.

**Image (modern/Dockerfile)**
- `Dockerfile:1-5` build stage `maven:3.9-eclipse-temurin-21`, copies only `pom.xml` and `src`, runs `mvn -B -q package`. No export of `/src`.
- `Dockerfile:7-9` `reports` stage copies only `surefire-reports/*.xml`.
- `Dockerfile:11-15` runtime `eclipse-temurin:21-jdk`, WildFly **26.1.3.Final** by URL, SHA-256 pinned on line 14 (`dd615f2d...`).
- `Dockerfile:16-20` copies the JDBC jar, runs `configure.cli`, removes `standalone_xml_history` and `data`.
- `Dockerfile:21` WAR copied as `standalone/deployments/ROOT.war`. `Dockerfile:25` CMD with `-Duser.timezone=UTC`.

**Server config (modern/server/wildfly/configure.cli)**
- `:4` module `org.postgresql` depends on `javax.api,javax.transaction.api`.
- `:5` driver class `org.postgresql.xa.PGXADataSource`. `:6` datasource `GpsDS`, `jdbc:postgresql://${env.DB_HOST:localhost}...`, checker `org.jboss.jca.adapters.jdbc.extensions.postgres.PostgreSQLValidConnectionChecker`, pool 2-20.
- `:7-9` removes root Undertow location and `ExampleDS`; `:8` sets EE default datasource to `java:/jdbc/GpsDS`.

**Runtime (compose.yml, schema)**
- `compose.yml:23-28` `modern` builds `./modern`, `DB_HOST: modern-db`, port 8080, health `/health`. `compose.yml:17-21` `modern-db` with `schema.sql` mounted.
- `modern/db/schema.sql:10,20-21` `TIMESTAMP` without zone, correct only in UTC. No `javax` in the file.

**Gates (gates.json, scripts/)**
- `gates.json:2` phase 4. `:17` work packages from 4. `:21` "modern build and tests": `docker compose build modern` then `docker build --target reports --output type=local,dest=modern/target/surefire-reports modern`. `:24` parity vs modern.
- `scripts/gates.mjs:14` deletes all old surefire XML. `:26` runs commands via `shell: true`. `:40-43` appends each result to the active run's `state.json`.
- `scripts/checks.mjs:12-15` changed files = diff vs merge-base with `main` plus untracked. `:22-23` policy read from base branch.
- `checks.mjs:57-71` evidence: needs `- **AC-n**` lines and table rows `| AC-n | Class.method |`; every named test must have passed. `:47` key uses last segment of classname.
- `checks.mjs:74-88` work packages: runs only if `state.json` pipeline is "agent team" (`runs/M3b-jakarta/state.json:7`, yes). Rows `| Tn | agent | wave | owns |`. Changed `modern/`, `web/`, `simulator/`, `k8s/`, `compose.yml` must be owned (`:86-87`). Shared paths are rejected only within one wave (`:83-85`).
- `checks.mjs:30-34` disabled-test regex; `:32` treats `modern/src/test/java8/*.java` as tests too.
- `.claude/protected.json:4-15` `harness` (`.claude/`, `scripts/`, `gates.json`, `CLAUDE.md`) from phase 1; `parity/` and `legacy/` from phase 4. `modern/` is not protected.

**Roles and guard**
- `.claude/roles.json:6` test-writer may write only `/src/test/`. `:7` implementer may write `^(modern|web|simulator|k8s)/` and `compose.yml`, denied `/src/test/`. `:8` reviewer writes nothing.
- `.claude/hooks/guard.mjs:14-22` DEPLOY list: `docker` only `push` and `login` are blocked (`:20`). `:129` `mvn deploy` blocked.
- `guard.mjs:24-25,135-136` role and protection checks on targets apply only to `WRITERS` (cp, mv, tee, sed -i, etc.) and `>`. `docker`, `mvn` and `node` have no target check.
- `guard.mjs:160-164` Edit/Write paths get the role and protection check. `guard.mjs:5` says a script written and then run is not inspected.
- `.claude/settings.json:4-19` allow list has no `docker` or `mvn` entries.

**Run and differences**
- `runs/M3b-jakarta/change.md` is still the empty template: no AC, no evidence row, no work package. The evidence and work-package gates will fail until it is filled.
- `runs/M3a-java-21-build/change.md:16` says the jakarta change "is mechanical and wide". `:19` puts `javax` to `jakarta` out of scope for M3a. `:32` says AC-2 "requires all 47", but the table names 9 tests.
- `docs/differences.md:7-11` five approved entries, all JDK-caused. `:8` nested-JSON depth depends on stack size.
- `backlog/M3-migration.md:8` M3b: one implementer, rename in its own commit.

## Traps
1. `guard.mjs:20,129,135-136` and `settings.json:4-19`: a rewrite run through `docker build --output` or `docker cp`, or through `mvn`, writes into `modern/` or `modern/src/test/` without a guard check. Only the gates catch it (`checks.mjs:86-87` ownership), and they do not check roles.
2. `Dockerfile:2-4` and `:1-5`: the container's `/src` is discarded. Rewritten sources reach `modern/` only by an out-of-band copy, and no stage exports them.
3. `roles.json:7` denies implementers `/src/test/`, but `RecordTimestamps.java` and `JsonBodyTest.java` contain `javax`. A recipe run over the whole tree changes tests, and no gate says who may do that.
4. `configure.cli:4` names `javax.api` and `javax.transaction.api` modules. A server change must rename them, and `Dockerfile:13-14` needs a new URL and SHA-256 from that release.
5. `pom.xml:36-41` test `javax.json` artifact: a jakarta test needs a different JSON-P artifact.
6. `pom.xml:62` and `Dockerfile:25` pin UTC in two places. `schema.sql:10,20-21` depends on it.
7. `differences.md:8` shows a server or stack change can shift error behaviour. Parity runs only what the suite tests.
8. `Dockerfile:1,11` tags are not digest-pinned, so the same build can change between runs.
9. `checks.mjs:47`: renaming a test class changes its evidence key.
10. `gates.mjs:26` and `Dockerfile:5` (`-q`): a failing build shows only `failed: <command>`.

## Unknowns
- Which server supports jakarta, its module names, its SHA-256, and whether a `javax` WAR deploys there. The repo does not say, and I did not check the web.
- Whether `docs/architecture.md:30-39` (WebLogic 15.1.1 or WildFly) was chosen for M3b. Not recorded in the repo.
- Whether the Docker build may reach Maven Central for OpenRewrite. No network policy in the repo.
- Who may change test sources in M3b: implementer (`roles.json:7` denies) or test-writer (`:6`). Not decided.
- Whether the rename changes any HTTP behaviour that the parity suite misses.
