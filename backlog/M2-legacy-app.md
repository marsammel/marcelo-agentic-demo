# M2 Legacy app

A believable enterprise Java app of its time that passes the parity suite.

- Java 8, WAR, `javax.*`: JAX-RS resources, stateless session beans, JPA, container-managed transactions, JNDI data source, `weblogic.xml`
- PostgreSQL in a container. Builds and runs with containers only: the Mac has no JDK or Maven
- One outdated library with a published vulnerability that the app really calls, noted in `docs/architecture.md`. M3 upgrades it
- The code stays portable: only `weblogic.xml` and the data source setup know about WebLogic, so TomEE is a real fallback
- The React map from `marcelo-gps-demo`, unchanged except for its API address
- A small simulator in Node that sends the same positions to one or several apps, so both maps can move together later

**Done when:** the parity suite passes, the map moves on the Mac, and one command starts everything.

**Needs from the human:** the WebLogic image (docs/mac-setup.md) and `phase` 3 in `gates.json` with its two commands.
