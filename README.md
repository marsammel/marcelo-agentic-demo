# Java modernization demo

The same GPS tracking app, twice: a legacy Java 8 / Java EE application, and its migration to Java 21 and Spring Boot.
One test suite judges both. Claude does most of the work inside a harness that checks it.

I built the legacy app for this demo. It isn't a production system.

**Status:** phase 5 of 6. Both apps pass the same parity suite, and the build, security scan and Kubernetes manifest are in place. The CI workflow has not run on GitHub yet; see the [backlog](backlog/README.md).

The [dashboard](docs/dashboard.html) is one HTML file: clone the repo and open it in a browser.

## Where to look
| Question | File |
|---|---|
| What rules can't be broken, and what enforces them? | [`docs/constitution.md`](docs/constitution.md) |
| How do the agents work together? | [`SKILL.md`](.claude/skills/marcelo-java-delivery/SKILL.md) |
| What stops it from doing damage? | [`guard.mjs`](.claude/hooks/guard.mjs) and [its tests](tests/harness/guard.test.mjs) |
| How is "done" decided? | [`gates.json`](gates.json), [`gates.mjs`](scripts/gates.mjs) |
| How did the workflow change, and why? | [`docs/harness.md`](docs/harness.md) |
| How do you know both apps behave the same? | [`docs/parity.md`](docs/parity.md), [`docs/parity-proof.md`](docs/parity-proof.md) |
| **Who are the agents, and what did each one do, for how long and for how much?** | [`docs/dashboard.html`](docs/dashboard.html), [`.claude/agents`](.claude/agents) |
| What may each agent change? | [`.claude/roles.json`](.claude/roles.json) |
| What did each run cost? | [`docs/metrics.md`](docs/metrics.md) |
| How are the apps built? | [`docs/architecture.md`](docs/architecture.md) |

## Run the demo
```sh
docker compose up --build -d     # then open http://localhost:5173
docker compose down -v           # stop and forget the data
```
The legacy app answers on <http://localhost:7001/api/devices> and the modern one on <http://localhost:8080/api/devices>.
The simulator feeds both. The map shows legacy; add `?app=modern` (<http://localhost:5173/?app=modern>) to see the modern app.

## Work on it
Needs Node 22, Git, Claude Code and a container engine such as Rancher Desktop: see [`docs/mac-setup.md`](docs/mac-setup.md).

```sh
node scripts/doctor.mjs         # is this computer ready?
node scripts/gates.mjs          # does everything pass?
claude
> /marcelo-java-delivery M3
```

**Changing a protected file** (you, not Claude): edit it yourself, or let Claude do it in a session that you unlock:

```sh
GUARD_UNLOCK=harness claude                # Mac. Or parity, legacy, or several with commas
$env:GUARD_UNLOCK = 'harness'; claude      # Windows. Afterwards: Remove-Item Env:GUARD_UNLOCK
```
Run the gates with the same setting, or the protected-files check will fail, as it should.

## License
[MIT](LICENSE)
