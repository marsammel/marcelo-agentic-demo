# M2 Legacy app

A believable enterprise Java app of its time: JAX-RS, stateless session beans, JPA, container transactions, a JNDI data source, one outdated library.

| Check | State |
|---|---|
| Compiles on JDK 8 with all warnings on | Yes |
| Parity suite on WildFly 26.1.3, Java 8, PostgreSQL 16 | 38 of 38 |
| Data survives a restart | Yes |
| Twelve simultaneous requests for one IMEI | One accepted, eleven get 409 |
| Same simulator feeding this app and .NET | Yes |
| Maven build and `docker compose up` | **Not run yet.** The WAR was built with `javac`, because Maven Central and Docker weren't available |
| WebLogic | **Not run yet** |
| Independent review | **Pending** |

What the suite caught while this was built: seven failures from one lazy-loading mistake. What it missed: JSON followed by junk was accepted.
That became a new case in the suite, checked against .NET first.
