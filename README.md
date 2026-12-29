# Java modernization demo

The same GPS tracking app, twice: a legacy Java 8 application on WebLogic, and its migration to Java 21 and Spring Boot.
One test suite judges both. Claude does most of the work inside a harness that checks it.

I built the legacy app for this demo. It isn't a production system.

**Status:** phase 1 of 6. The harness works and has tests. The applications don't exist yet; see the [backlog](backlog/README.md).

## Where to look
| Question | File |
|---|---|
| What rules can't be broken, and what enforces them? | [`docs/constitution.md`](docs/constitution.md) |
| How does the agent work? | [`SKILL.md`](.claude/skills/marcelo-java-delivery/SKILL.md), [`reviewer.md`](.claude/agents/reviewer.md) |
| What stops it from doing damage? | [`guard.mjs`](.claude/hooks/guard.mjs) and [its tests](tests/harness/guard.test.mjs) |
| How is "done" decided? | [`gates.json`](gates.json), [`gates.mjs`](scripts/gates.mjs) |
| Why is it simpler than the .NET version? | [`docs/harness.md`](docs/harness.md) |
| What did it cost? | [`docs/metrics.md`](docs/metrics.md) |
| How are the apps built? | [`docs/architecture.md`](docs/architecture.md) |

## Use it
Needs Node 22, Git and Claude Code. Later phases add JDK 8, JDK 21, Maven and Docker.

```powershell
node scripts/gates.mjs          # check that everything passes
claude
> /marcelo-java-delivery M1
```

**Changing a protected file** (you, not Claude): edit it yourself, or let Claude do it in a session that you unlock:

```powershell
$env:GUARD_UNLOCK = 'harness'; claude      # or 'parity', 'legacy', or several with commas
Remove-Item Env:GUARD_UNLOCK               # when you finish
```
Run the gates in that same terminal, or the protected-files check will fail, as it should.
