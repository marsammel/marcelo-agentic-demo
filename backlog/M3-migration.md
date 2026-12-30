# M3 Migration to Java 21 and Spring Boot

Always the same exit condition: the parity suite passes, untouched, and every difference a client could notice is listed.

| Slice | What | Natural split for the team |
|---|---|---|
| **M3a** | Same app, built and running on Java 21 | Built by version 2 of the workflow ([run](../runs/M3a-java-21-build/change.md)); merged |
| **M3b** | `javax` to `jakarta`, and a server that supports it. OpenRewrite does the rename; its commit is separate from hand edits | One implementer: a recipe doesn't split |
| **M3c** | EJB, JAX-RS and JNDI to Spring Boot | **The one to record.** Three implementers after a shared first wave: `domain` and `service` (transactions, locks), `web` (routes, errors, CORS), build and configuration (POM, `application.yml`, Dockerfile, `compose.yml`) |
| **M3d** | Vulnerable `commons-io`, and the map and simulator pointed at both apps | Two implementers: `modern` and `web` with `simulator` |

**Left for M4:**
- `modern` exits if it starts without its database, so it needs a restart policy outside `docker compose`'s start order.
- No gate builds `web/` or runs its tests. The gate should also test which address `API_URL` picks, not only `chooseApi` (M3d review).

**Traps for M3c**
- Spring doesn't roll back on checked exceptions unless told to. `ServiceException` is checked.
- One exclusive lock per device, taken in id order, must survive the move. The parallel tests are there for this.
- Spring answers 400 for a malformed id where the contract says 404, and it writes its own error bodies.
- `errorKind` is a number on the wire, and nulls are written.
- The 409 for a duplicate IMEI depends on finding `UQ_DEVICE_IMEI` in the exception text. On `PUT`, Hibernate 7.4 also logs a second, misleading error (`25P02`).
