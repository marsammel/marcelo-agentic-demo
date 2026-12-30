# Scout: domain and service (M3c)

Scope: `modern/src/main/java/com/example/gps/{domain,service}`, `persistence.xml`, `db/schema.sql`. Web mapping read only where the question needs it.

## Facts

**EJB annotations in use**
- `@Stateless` on `DeviceService` (DeviceService.java:18) and `PositionService` (PositionService.java:26).
- `@TransactionAttribute(SUPPORTS)`: `DeviceService.list` (:28-29), `DeviceService.get` (:33-34), `PositionService.latest` (:75-76), `PositionService.trail` (:94-95).
- No annotation, so REQUIRED: `DeviceService.create/update/delete` (:57, :66, :74), `PositionService.ingest` (:43). Private `lock` and `flush` run inside them.
- `@ApplicationException(rollback = true)` on `ServiceException` (ServiceException.java:6), which extends `Exception` (:7).
- `@PersistenceContext(unitName="gps")` EntityManager (DeviceService.java:25-26, PositionService.java:33-34). `@EJB DeviceService` injected into PositionService (:36-37).
- No `@Lock`, `@Version`, `@Asynchronous`, `@Schedule` or `@Timeout` found.

**Locks**
- Pessimistic write via query lock mode: `DeviceService.lock` (DeviceService.java:46-55), `PositionService.lockInOrder` (PositionService.java:106-117). Used by update and delete (DeviceService.java:68, :75) and by ingest (PositionService.java:53).
- Lock order: ingest collects valid device ids into a `TreeSet<String>` (PositionService.java:46, :50) and locks them in that order. Update and delete lock one id.
- Locks are held until commit (REQUIRED).
- No lock timeout in `persistence.xml` or code (not found).

**Queries** (Device.java:21-22; Position.java:25-35)
- `Device.all` ORDER BY key; `Device.byId`.
- `Position.trail` JOIN FETCH device, ORDER BY key DESC; `Position.keys`; `Position.latest` JOIN FETCH with a correlated MAX(recordedAt) subquery, ORDER BY key; `Position.trim`; `Position.deleteByDevice` (bulk JPQL).

**Flushes**
- `DeviceService.flush` calls `em.flush()` after `persist` (create, DeviceService.java:61-62) and after `apply` (update, :70).
- `trimHistory` runs a keys query and a bulk DELETE per locked device on every ingest (PositionService.java:68-70, :128-140).

**Entity mappings**
- `Device` to DEVICE: key from DEVICE_SEQ (alloc 1); PUBLIC_ID not updatable; NAME 60; IMEI 15, nullable; COLOR 7; CREATED_AT `@Temporal(TIMESTAMP)`, not updatable (Device.java:28-48).
- `Position` to GPS_POSITION: key from GPS_POSITION_SEQ (alloc 1); `@ManyToOne(LAZY, optional=false)` device, not updatable (Position.java:41-49); LAT/LNG primitive double; SPEED_KMH and HEADING nullable; RECORDED_AT and RECEIVED_AT `@Temporal(TIMESTAMP)` (Position.java:57-69).
- `schema.sql`: DEVICE and GPS_POSITION match the mappings. UQ_DEVICE_IMEI is UNIQUE on a nullable IMEI (schema.sql:8). FK DEVICE_KEY with no cascade (:15). Indexes IX_POSITION_ARRIVAL (:24) and IX_POSITION_RECORDED (:25).
- `persistence.xml`: JTA, `jdbc/GpsDS`, two classes, `exclude-unlisted-classes`, `shared-cache-mode NONE`, `validation-mode NONE` (persistence.xml:3-10).

**Lazy loading after the transaction**
- `Position.device` is LAZY. `JsonViews` reads `p.getDevice()` (JsonViews.java:28, :33) for trail and latest results. Both queries JOIN FETCH, so they are initialised. Ingest results are not serialised as entities (PositionResource.java:131-142).

**Timestamps**
- `java.util.Date` with `TemporalType.TIMESTAMP` (Device.java:46; Position.java:63, :67). No zone stored or converted in code.
- Server time: `new Date()` (DeviceService.java:59). `now` is taken once per ingest batch for receivedAt and the default recordedAt (PositionService.java:44, :64, :66).
- Output: `SimpleDateFormat` `yyyy-MM-dd'T'HH:mm:ss.SSS'Z'`, forced to UTC (JsonViews.java:55-58).
- UTC is forced by `-Duser.timezone=UTC` in modern/Dockerfile:25 and modern/pom.xml:62 only.
- recordedAt rule: more than 5 min in the future is rejected (PositionService.java:31, :157-158). No lower bound.

**ServiceException to HTTP**
- `HttpProblem` (web/HttpProblem.java:18-28): VALIDATION 400, NOT_FOUND 404, CONFLICT 409, `application/problem+json`. Default branch throws IllegalStateException (:26-27).
- `UnexpectedErrorMapper` (web/UnexpectedErrorMapper.java:17-23): other exceptions become 500 with a generic detail.
- Ingest does not throw ServiceException. Per-report results go into the response with `errorKind` = `Kind.ordinal()` (PositionResource.java:140-142; ServiceException.java:11-12).

## Traps

1. **Checked exception and commit.** `ServiceException` is rolled back only because of `@ApplicationException(rollback=true)`. Plain Spring `@Transactional` rolls back only on unchecked exceptions, so the CONFLICT and NOT_FOUND throws (DeviceService.java:52, :86) would commit. The CONFLICT throw comes after a failed `em.flush()`.
2. **Duplicate IMEI detection is by text.** `isDuplicateImei` searches the whole cause chain for "UQ_DEVICE_IMEI", case-insensitive (DeviceService.java:92-99). If exception translation or the message changes, the 409 becomes a raw error.
3. **Lock order depends on string sort.** `TreeSet<String>` (PositionService.java:46) uses UTF-16 order. Any other order in a port can deadlock two overlapping batches.
4. **Unchecked failure rolls back the whole batch.** A RuntimeException from persist or trim (PositionService.java:65-70) rolls back every report in the batch and becomes 500, not per-report errors.
5. **Null device id.** `ids.add(null)` on a TreeSet throws NPE (PositionService.java:50). The web layer prevents this (PositionResource.java:111-119), so the service does not guard it.
6. **Lazy loading masked by Spring.** Spring Boot's default open-in-view keeps the session open through the request. That would hide a LazyInitializationException that the JAX-RS code would hit today (JsonViews.java:28, :33).
7. **Time zone depends on JVM setting.** Stored `TIMESTAMP` values use the JVM zone. Only the Dockerfile and the test argLine set UTC.
8. **Millisecond precision.** schema.sql sets no fractional precision (schema.sql:10, :20-21), while output always prints `.SSS`.
9. **Order of "latest" and "trail".** `latest` picks the newest recordedAt via MAX and breaks ties by oldest key (Position.java:28-31). `trail` orders by key DESC, which is arrival order, not recordedAt (Position.java:25).
10. **Trail check order.** The limit check runs before the device lookup (PositionService.java:96-100), so a bad limit on an unknown device gives 400, not 404.
11. **Delete order.** Positions are removed with a bulk JPQL DELETE before the device (DeviceService.java:76-77). Bulk JPQL bypasses the persistence context, and the FK has no cascade (schema.sql:15).
12. **Trim per device, per batch.** Each ingest keeps only the newest 200 positions per device (PositionService.java:31, :128-140).
13. **Null IMEI.** A blank IMEI becomes null (DeviceService.java:121-123), which the unique index allows many times. Name is trimmed and colour lower-cased before saving (DeviceService.java:101-105).
14. **No optimistic lock.** No `@Version` anywhere. Last write wins after the pessimistic lock.
15. **Validation mode off.** `validation-mode NONE` means no Bean Validation runs on entities (persistence.xml:10).

## What Spring would change by default (from code, not tested)
- `@Transactional` commits on checked exceptions (trap 1).
- `SUPPORTS` maps directly. Lock queries need a transaction, or Spring throws on `PESSIMISTIC_WRITE` outside one.
- Open-in-view is on by default in Spring Boot, which changes lazy-loading behaviour (trap 6).
- Persistence exceptions thrown through a `@Repository` or Spring Data proxy are translated. Direct `EntityManager` use in a plain `@Service` is not. The `catch (PersistenceException)` at DeviceService.java:84 depends on which applies.

## Unknowns
- Database product and dialect. The backlog's "25P02" suggests PostgreSQL, but no dialect or driver is in this area.
- WildFly transaction and lock timeouts, and the datasource definition (not in this area).
- How `JsonBody` parses dates, which sets the input time zone (not read).
- Hibernate 7 default for `TIMESTAMP` with `java.util.Date` when the JVM zone differs from UTC (not verified).
- Whether a CONFLICT thrown after a failed flush leaves a session that can commit (not verified).
