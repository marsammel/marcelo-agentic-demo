# Scout: modern/src javax to jakarta (M3b)

Scope: modern/src/main, modern/src/test, modern/src/test/java8, plus modern/pom.xml, modern/Dockerfile, modern/server/wildfly/configure.cli, modern/db/schema.sql. Nothing was built or run.

## Facts

**javax.* packages that move to jakarta.\***
- javax.persistence: domain/Device.java:5-15, domain/Position.java:5-18, service/DeviceService.java:13-16, service/PositionService.java:22-24
- javax.ejb: service/DeviceService.java:10-12, service/PositionService.java:18-21, service/ServiceException.java:3 (`@ApplicationException(rollback = true)`, line 6)
- javax.enterprise.context.RequestScoped: web/DeviceResource.java:13, web/PositionResource.java:15
- javax.servlet: web/CorsFilter.java:7-14
- javax.ws.rs: web/DeviceResource.java:18-30, web/PositionResource.java:23-30, web/GpsApplication.java:3-4, web/HealthResource.java:3-6, web/HttpProblem.java:5-9, web/UnexpectedErrorMapper.java:5-8, web/JsonBody.java:17
- javax.json (Java EE API, not JDK) incl. javax.json.stream.JsonParser: web/JsonBody.java:9-16, web/JsonViews.java:8-9, web/HttpProblem.java:4, web/DeviceResource.java:14-17, web/PositionResource.java:16-22; test JsonBodyTest.java:10-11

**JDK packages that stay:** javax.xml.datatype.DatatypeFactory at web/JsonBody.java:18 (used at :28, :80).
**JDK 8 only (not in Maven build):** javax.xml.bind.DatatypeConverter at modern/src/test/java8/RecordTimestamps.java:3. The file says Maven ignores the folder (line 6). It does not compile on JDK 11+.

**Build dependencies:** javaee-api 8.0, scope provided (pom.xml:17-22). org.glassfish:javax.json 1.1.4, test scope (pom.xml:36-41). commons-io 2.11.0 is compiled into the WAR (pom.xml:23-28). Release 21 (pom.xml:11). Surefire argLine -Duser.timezone=UTC (pom.xml:62). Maven plugins: compiler 3.11.0, war 3.4.0, surefire 3.5.2, dependency 3.6.1 (pom.xml:50, 55, 60, 69). Postgres driver 42.2.30 (pom.xml:13).

**Descriptors and schema versions**
- persistence.xml:2 `xmlns=http://xmlns.jcp.org/xml/ns/persistence version="2.2"`. Unit `gps`, transaction-type JTA (:3). No `<provider>` and no hibernate.* properties, so the JPA provider is whatever the server supplies. Not found in repo.
- persistence.xml:5 `<jta-data-source>jdbc/GpsDS</jta-data-source>` (no java:/ prefix). The link to configure.cli:6 `java:/jdbc/GpsDS` exists only through default-bindings at configure.cli:8.
- persistence.xml:6-7 lists Device and Position. :8 exclude-unlisted-classes=true. :9 validation-mode NONE.
- web.xml:2 javaee namespace, `version="4.0"`. Filter `cors` (web.xml:4-15), init param `origins` (:8-9).
- beans.xml:2 javaee namespace, `version="2.0"`, bean-discovery-mode annotated.
- jboss-web.xml:3 context-root `/` (no namespace). weblogic.xml:2-3 weblogic namespace, context-root `/`.
- No xsi:schemaLocation in any of these files.

**JNDI and server setup**
- configure.cli:6 `data-source add --name=GpsDS --jndi-name=java:/jdbc/GpsDS`, with pool 2-20 and IronJacamar class `org.jboss.jca.adapters.jdbc.extensions.postgres.PostgreSQLValidConnectionChecker`.
- configure.cli:4 `module add ... --dependencies=javax.api,javax.transaction.api` and resource `/tmp/postgresql.jar`.
- configure.cli:5 driver jdbc-driver `postgresql`. configure.cli:7 removes the undertow `location=/`. configure.cli:9 removes ExampleDS.
- Dockerfile:13-15 WildFly 26.1.3.Final, sha256 pinned. Dockerfile:21 deploys as ROOT.war. Dockerfile:25 `-Duser.timezone=UTC`.
- Application path `/` at web/GpsApplication.java:7.

**Entities and queries (all HQL/JPQL, no native SQL, no org.hibernate import found)**
- Device.java:19-23 table DEVICE; named queries Device.all (`ORDER BY d.key`) and Device.byId.
- Device.java:28-32 Long key, SEQUENCE DEVICE_SEQ, allocationSize=1. Device.java:35 PUBLIC_ID String(36), not a UUID type. Device.java:46-48 `@Temporal(TIMESTAMP)` java.util.Date, createdAt.
- Position.java:21-36 table GPS_POSITION; five named queries. Position.latest (:29-31) uses a correlated MAX(recordedAt) subquery. Position.trail, Position.latest (:24-25, :30) use JOIN FETCH p.device.
- Position.java:47 `@ManyToOne(fetch = LAZY, optional = false)`. Position.java:63-69 two `@Temporal(TIMESTAMP)` Date columns.
- No @Version, no collections, no cascade, no @Enumerated, no native query found.

**Transactions and locks**
- DeviceService.java:28-40 and PositionService.java:75-103: SUPPORTS on reads. Other methods use the default REQUIRED.
- DeviceService.java:46-55 and PositionService.java:106-117: PESSIMISTIC_WRITE. PositionService.java:105-106 sorts device ids so locks are taken in one order.
- PositionService.java:43-72 ingest. Trim runs after persist: PositionService.java:128-139 (Position.keys query, then bulk Position.trim executeUpdate).
- DeviceService.java:80-99 maps a duplicate IMEI to 409 by matching "UQ_DEVICE_IMEI" in the message of each cause.

**Json and parsing (server provides JSON-P)**
- JsonBody.java:43-58 uses Json.createParser, parser.next(), hasNext(), and catches JsonException and NoSuchElementException.
- JsonBody.java:24-25 DATE_TIME regex. JsonBody.java:80 DatatypeFactory.newXMLGregorianCalendar(...).toGregorianCalendar().getTime().
- JsonViews.java:55-58 SimpleDateFormat, UTC, pattern with .SSS and literal Z.
- JsonViews.java:40, 50 write lat, lng, speedKmh, heading as JSON numbers.

**Tests**
- JsonBodyTest.java:31 expects 28 accepted timestamps and :39 expects 14 rejected, both from resources/timestamps-java8.tsv (42 lines). Values were recorded on JDK 8 (RecordTimestamps.java:7).
- JavaVersionTest.java:19 checks class file major version 65 (Java 21).

**DB schema:** modern/db/schema.sql. Sequences at :1-2 (default increment 1). TIMESTAMP without zone at :10, :20, :21. Unique UQ_DEVICE_PUBLIC_ID and UQ_DEVICE_IMEI at :6, :8. compose.yml:20 applies it at container init. No hbm2ddl found.

## Traps

1. DeviceService.java:94: duplicate IMEI is detected from message text. A changed driver or provider message turns 409 into 500 with no compile error.
2. JsonBody.java:48, 54: trailing data and empty body are detected through JSON-P provider behaviour (hasNext, NoSuchElementException). Another provider can change the 400 cases.
3. JsonBody.java:80 with no zone in the input: the result depends on the JVM default time zone. Only UTC from Dockerfile:25 and pom.xml:62 keeps it stable. schema.sql timestamps have no zone.
4. Position.java:25, 30 and JsonViews.java:28-35: entities are read after their transaction ends (PositionService.java:95-102 and :76-91). They rely on JOIN FETCH p.device for the lazy association. Losing the fetch fails at run time (architecture.md:50).
5. PositionService.java:65 then :129-138: persist, then a query and a bulk delete in the same transaction. The result depends on the provider flushing before query and bulk statements.
6. Position.java:29-31 and PositionService.java:77-83: ties on the max recordedAt return several rows per device. The Java de-duplication keeps the first by key. A change in query or sort behaviour changes which row wins.
7. HQL uses an attribute named `key` (Device.java:21, 29-32; Position.java:25-35, 44-45). Not verified against Hibernate 6 or a newer provider.
8. PESSIMISTIC_WRITE (DeviceService.java:49; PositionService.java:111) is the deadlock guard together with sorted ids (PositionService.java:46, 105). No lock timeout is set in code.
9. DatatypeFactory (JsonBody.java:28) takes the JAXP implementation found on the classpath. A server or WAR library can change it.
10. JSON number text (JsonViews.java:40, 50) comes from the JSON-P provider. The parity tests depend on it.
11. Test JSON-P (pom.xml:36-41, org.glassfish:javax.json 1.1.4) is javax-namespace. JsonBodyTest imports javax.json (JsonBodyTest.java:10-11). The jakarta version needs a jakarta implementation.
12. persistence.xml:3 and :5 name the transaction type and JNDI name. Provider and JTA data source are server-supplied (not found in repo). Moving server moves the provider.
13. Schema version strings: persistence.xml:2 (2.2), web.xml:2 (4.0), beans.xml:2 (2.0) all sit under the javax/jcp namespace. Each needs a jakarta.ee namespace and a matching version.
14. configure.cli:4 (module names javax.api, javax.transaction.api, /tmp path), :6 (IronJacamar class), :7 (undertow location), :8 (default-bindings) are WildFly 26 specific. Not checked against any other server.
15. ServiceException.java:6: rollback = true is the only rollback rule. It has to survive the rename (jakarta.ejb.ApplicationException).
16. UnexpectedErrorMapper.java:12, 18-19 maps all Exception and unwraps WebApplicationException. Mapper precedence can change with the JAX-RS version (for example for unmatched routes or 415).
17. DeviceResource.java:37 says a non-GUID id is a 404 because it matches no route. That depends on the JAX-RS path matcher.
18. The java8 tool (RecordTimestamps.java:3) uses javax.xml.bind. It is outside the Maven build, so the rename does not touch it, but it cannot be run on JDK 21.
19. architecture.md:47 says the legacy app uses Hibernate 5, and the WildFly 26 provider version is not pinned anywhere in the repo.

## Unknowns

- Which JPA provider and version runs in WildFly 26.1.3, and which one a target server would supply. Not in the repo.
- How WildFly resolves persistence.xml:5 `jdbc/GpsDS` against configure.cli:6 `java:/jdbc/GpsDS`. The code shows only default-bindings (configure.cli:8).
- Which JSON-P provider and JAXP implementation WildFly 26 supplies at run time. Not in the repo.
- Whether the target server still has the module names in configure.cli:4 and the IronJacamar class in configure.cli:6.
- Whether the HQL `key` attribute and the query behaviour in traps 4-7 hold in the target provider. Only a test run can show it.
- Whether modern/target/surefire-reports (present in the workspace) matches the current code. Not checked.
