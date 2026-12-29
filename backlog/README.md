# Backlog

One item per phase. Deliver with `/marcelo-java-delivery <ID>`. The human moves `phase` in `gates.json` when the exit condition is met.

| ID | Item | Exit condition |
|---|---|---|
| **H1** | Harness | Done: harness tests pass |
| **M1** | [Parity suite](../docs/parity.md) | Built: green against the .NET app, and it notices [deliberate breaks](../docs/parity-proof.md). Independent review pending |
| **M0** | [Mac ready for the demo](../docs/mac-setup.md) | `node scripts/doctor.mjs` shows nothing to fix. WebLogic image optional |
| **M2** | [Legacy app](M2-legacy-app.md): Java 8, Java EE 8 | Built: passes the suite on WildFly, and the containers work on Windows. Independent review and the Mac pending; tag `legacy-baseline` after the review |
| **M3** | Migration, in slices: build and Java 21 · `jakarta` · EJB to Spring · JNDI to configuration · vulnerable library | Same suite green, untouched. Every difference approved |
| **M4** | GitHub Actions: gates, coverage, CodeQL, Trivy. Kubernetes manifest | Green pipeline; a planted vulnerability turns it red |
| **M5** | Side-by-side demo page, metrics, 10-minute script | Rehearsed twice |

If time runs short, cut Kubernetes first, then WebLogic (WildFly already works). Never the parity suite.
