# M2 Legacy app

A believable enterprise Java app of its time: JAX-RS, stateless session beans, JPA, container transactions, a JNDI data source, one outdated library.

| Check | State |
|---|---|
| Compiles on JDK 8 with all warnings on | Yes |
| Parity suite on WildFly 26.1.3, Java 8, PostgreSQL 16 | 47 of 47 |
| Data survives a restart | Yes |
| Twelve simultaneous requests for one IMEI | One accepted, eleven get 409 |
| Same simulator feeding this app and .NET | Yes |
| Containers (Maven build and `docker compose up`) | Work on the Windows PC, confirmed by Marcelo on 29 Dec. Not tried on the Mac yet |
| WebLogic | **Not run yet** |
| Independent review | [First review](../docs/reviews/M2-review-1.md): 3 majors, fixed in [M2b](../runs/M2b-review-fixes/change.md) |

What the suite caught while this was built: seven failures from one lazy-loading mistake. What it missed: JSON followed by junk was accepted.
That became a new case in the suite, checked against .NET first.
