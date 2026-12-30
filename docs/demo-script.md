# Ten-minute demo

## Before the demo
```bash
node scripts/doctor.mjs
docker compose up --build -d
```
- Open `http://localhost:5173/?view=compare` in a window about 1920 px wide. Both maps must show three moving vehicles. On a narrower screen, zoom each map out once, or vehicles can leave the view.
- The map tiles need internet. Without it, the vehicles move on a grey background.
- Run the parity commands below once, so nothing is downloaded live.
- Record the backup video.
- Open these tabs: `GpsApplication.java` (modern), `ServiceException.java` (legacy and modern), `docs/differences.md`, `docs/workflow-metrics.md`, `docs/dashboard.html`.

## The ten minutes

| Time | Say | Show | If it fails |
|---|---|---|---|
| 0 to 1 | A small GPS tracking app, built twice as a demonstration: Java 8 with Java EE 8, then Java 21 with Spring Boot | The comparison page | Video |
| 1 to 3 | Same map, same simulator, two separate databases. Either app runs without the other | `docker compose stop legacy`, then `docker compose start legacy` | Video |
| 3 to 5 | Behaviour is the contract. The suite sees only HTTP and runs against both. Every accepted difference is listed and approved | The parity commands, then `docs/differences.md` | Show the last gate results |
| 5 to 7 | A trap in the migration: Spring doesn't roll back on checked exceptions by default. The legacy app said so per exception; modern says it once, for all | `@ApplicationException(rollback = true)` in legacy, `rollbackOn = RollbackOn.ALL_EXCEPTIONS` in modern | Code is local, no fallback needed |
| 7 to 9 | Agents plan, test, build and review in separate sessions. Gates judge the result, and a human approves the plan and the merge | `docs/dashboard.html`, then the form-request finding in `docs/workflow-metrics.md` | Read the figures from the document |
| 9 to 10 | What isn't proven, and what comes next | The limits below | |

While legacy is stopped, modern updates only every 5 seconds or so, because the simulator waits for both apps. Say so before someone asks. Legacy needs about 20 seconds to come back.

## Parity, live
The simulator sends positions to every device it finds, including the suite's test devices, so stop it first.
```bash
docker compose stop simulator
node scripts/parity.mjs --label legacy --url http://localhost:7001
node scripts/parity.mjs --label modern --url http://localhost:8080
docker compose start simulator
```

## Say it plainly
- CI on GitHub: written, **not yet run**. Update this once it has.
- Kubernetes manifest: checked and validated, **never deployed**.
- WebLogic: the goal for the legacy app, **not yet run**. It runs on WildFly.
- Security: the local scan failed, as it should, when a vulnerable `log4j-core` was planted in a copy.
- No login and no TLS to the database. This is a demonstration, not a production system.
- No time-saved figure: there is no baseline.

## If asked
| Question | Answer |
|---|---|
| Why leave WebLogic? | This app needs no JMS, XA or T3. With those, or a close deadline, upgrading WebLogic is the better choice (`docs/architecture.md`, decision 4) |
| Why does legacy still have the old `commons-io`? | It's the "before". The flaw is in a class neither app calls |
| What did review catch? | A form request that could exhaust memory, and a health check that would have killed a recovering app |
| What would you change? | Record gate times and the status of each finding, and add branch protection and a sandbox |
