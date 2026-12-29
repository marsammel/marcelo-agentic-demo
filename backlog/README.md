# Backlog

One item per phase. Deliver with `/marcelo-java-delivery <ID>`. The human moves `phase` in `gates.json` when the exit condition is met.

| ID | Item | Exit condition |
|---|---|---|
| **H1** | Harness | Done: harness tests pass |
| **M1** | [Parity suite](M1-parity-suite.md) | Green against the .NET app; fails when behaviour is changed on purpose |
| **M2** | Legacy app: Java 8, WebLogic 12.2.1.4 | Same suite green, web and simulator work. Tag `legacy-baseline` |
| **M3** | Migration, in slices: build and Java 21 · `jakarta` · EJB to Spring · JNDI to configuration · vulnerable library | Same suite green, untouched. Every difference approved |
| **M4** | GitHub Actions: gates, coverage, CodeQL, Trivy. Kubernetes manifest | Green pipeline; a planted vulnerability turns it red |
| **M5** | Side-by-side demo page, metrics, 10-minute script | Rehearsed twice |

If time runs short, cut Kubernetes first, then WebLogic (use TomEE). Never the parity suite.
