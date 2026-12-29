# Java modernization demo

A small GPS tracking app built twice: first as a legacy Java 8 application on WebLogic, then migrated to
Java 21 and Spring Boot. Both must behave the same, and that is measured. It was built as a demonstration;
never describe the legacy app as a real production system.

@docs/constitution.md

## Where things are
- `docs/architecture.md`: target structure, decisions, known traps. Read it before planning a change.
- `gates.json`: current phase and the checks due in it. `backlog/`: the work items.
- `runs/<id>/`: the record of each change. `state.json` is written by scripts only.

## Commands
- `node scripts/gates.mjs`: every check due in this phase. This is the definition of done.
- `node scripts/run.mjs status`: the active run.

## How work happens
Changes to product code go through the `marcelo-java-delivery` skill. Questions and doc fixes don't need it.

If a hook blocks you, don't look for another route. Say what you needed and why.
