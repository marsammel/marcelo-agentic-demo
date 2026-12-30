# M3c From EJB, JAX-RS and JNDI to Spring Boot

## Goal
`modern/` is a Spring Boot 4.2 application in a plain Java 21 image, with no application server. It still passes the same parity suite.

## Decisions
- **Keep the hand-written JSON code** (`JsonBody`, `JsonViews`) **and Parsson 1.1.9**, the version WildFly has now. Jackson would change nulls, `errorKind`,
  number coercion and the limits in differences 2 and 6. Controllers return JSON as `String`.
- **One global rollback rule**, `@EnableTransactionManagement(rollbackOn = RollbackOn.ALL_EXCEPTIONS)`, not `rollbackFor` on each method.
  Today the rule sits on the exception and covers every service. The global rule does too, and a new method can't forget it.
- **H2 (test scope) for the transaction test.** The image build has no PostgreSQL. H2 can prove Spring's rollback; parity proves PostgreSQL's locks and error text.
- **Keep the 10 MB body limit.** It came from WildFly, and Tomcat has none for JSON. `JsonBody` enforces it now.
- **Keep the class names** (`DeviceResource`, ...), so the diff shows behaviour and not renames.
- **Two parallel implementers, not three.** Nothing compiles against Spring before the POM exists, so build and configuration go first, alone.
  No recipe runs, so no mechanical commit is needed.

## Out of scope
`commons-io` (M3d), Jackson, Spring Data repositories, Actuator, `domain/`, the schema, `compose.yml`, `legacy/`, `parity/`

## Acceptance criteria
- **AC-1** The modern build shall produce no class that refers to EJB, JAX-RS, CDI or a Java EE `javax` package.
- **AC-2** When the parity suite runs against the Spring Boot app, the app shall pass every test, with `parity/` unchanged.
- **AC-3** If a transactional method throws `ServiceException`, then the app shall undo everything the method wrote and pass on that same exception.
- **AC-4** If an IMEI is already registered, then create and update shall fail with a conflict (409) and leave stored devices as they were.
- **AC-5** While requests for the same devices run in parallel, the app shall lose no position, keep only the last 200 and not deadlock.
- **AC-6** If an id is malformed, a URL is unknown or a method is not supported, then the app shall answer 404, 404 or 405, with no body.
- **AC-7** If the content type is not JSON, multipart included, then the app shall answer 415 with the usual error.
- **AC-8** If something unexpected fails, then the app shall answer 500 with the usual error and reveal no internal detail.
- **AC-9** If a body is over 10,485,760 bytes, then the app shall answer 413 with the usual error and call no service.
- **AC-10** If `limit` is present but empty, then the app shall answer 400. When it is repeated, the app shall use the first value.
- **AC-11** When a URL ends in `/`, the app shall answer as it does without it.

## Evidence
AC-2 names tests from each area; the `parity vs modern` gate requires all 47.

| AC | Test |
|---|---|
| AC-1 | `JakartaNamespaceTest.no_class_uses_ejb_jax_rs_or_cdi`, `JakartaNamespaceTest.no_class_uses_java_ee_packages` |
| AC-2 | `Health.returns_ok`, `Devices.create_returns_the_device_and_its_location`, `Devices.names_keep_accents_and_emoji`, `Devices.update_checks_the_body_before_the_id`, `Ingest.one_bad_item_does_not_reject_the_batch`, `Latest.goes_by_recorded_time_not_arrival`, `Trail.goes_by_arrival_newest_first`, `Cors.only_the_web_app_origin_is_allowed`, `Cors.the_web_app_can_read_errors` |
| AC-3 | `ServiceTransactionTest.a_checked_failure_undoes_what_was_written` |
| AC-4 | `ServiceTransactionTest.a_duplicate_imei_conflicts_and_changes_nothing`, `Devices.duplicate_imei_conflicts` |
| AC-5 | `Ingest.parallel_batches_lose_nothing`, `Parallel.batches_naming_devices_in_any_order_all_succeed`, `Parallel.batches_keep_only_the_last_200_positions`, `Parallel.a_device_can_be_deleted_while_it_reports`, `Parallel.a_lost_race_with_a_delete_is_not_a_server_error` |
| AC-6 | `WebContractTest.unmatched_requests_have_no_body`, `Devices.malformed_id_is_404_not_400`, `Devices.unsupported_method_is_405` |
| AC-7 | `WebContractTest.multipart_is_415`, `Devices.writes_require_json_content_type` |
| AC-8 | `WebContractTest.unexpected_failures_hide_the_details` |
| AC-9 | `WebContractTest.bodies_over_10_mb_are_413` |
| AC-10 | `WebContractTest.empty_limit_is_400_and_the_first_of_several_wins` |
| AC-11 | `WebContractTest.a_trailing_slash_changes_nothing` |

## Work packages
| Package | Agent | Wave | Owns | Work |
|---|---|---|---|---|
| T1 | test-writer | 1 | `modern/src/test/java/` | `ServiceTransactionTest`, `WebContractTest`, changes to `JakartaNamespaceTest` |
| T2 | implementer | 2 | `modern/pom.xml`, `modern/Dockerfile`, `modern/server/`, `modern/src/main/resources/`, `modern/src/main/webapp/`, `modern/src/main/java/com/example/gps/GpsApplication.java` | POM, main class, configuration, image; WildFly files go |
| T3 | implementer | 3 | `modern/src/main/java/com/example/gps/service/` | EJB to Spring: transactions and locks |
| T4 | implementer | 3 | `modern/src/main/java/com/example/gps/web/` | JAX-RS to Spring MVC: routes, errors, CORS |
| T5 | implementer | 4 | `modern/pom.xml`, `modern/Dockerfile`, `modern/src/main/` | Remove the temporary APIs, get the gates green, compare with legacy |

The full build is red until wave 4, on purpose. After wave 2 everything compiles, so T3 and T4 can each run their own test class without the other's work.
**For the orchestrator:** tell T3 and T4 they may use `docker run --rm` with Maven on their own copy of `modern/` in the scratchpad, each with its own Maven cache
volume. They must not touch the compose stack.

**T1.** Both new classes set `spring.datasource.url` to an in-memory H2 (`DB_CLOSE_DELAY=-1`), `spring.sql.init.mode=always` and `spring.sql.init.schema-locations=file:db/schema.sql`.
- `com.example.gps.service.ServiceTransactionTest`: `@SpringBootTest`, no web server, and never `@Transactional` itself. For AC-3, a probe bean in the test persists a `Device`, flushes, then
  throws `ServiceException` from a plain `@Transactional` method. The row must be gone and the exception must be the same object. For AC-4, use the real `DeviceService` for create and update.
- `com.example.gps.web.WebContractTest`: `@SpringBootTest` on a random port, `@MockitoBean` for `DeviceService` and `PositionService`, requests with the JDK `HttpClient`.
  AC-6 covers GET, PUT and DELETE with a malformed id, and POST to an unknown URL. AC-7 covers multipart with and without a boundary. AC-9: exactly 10,485,760 bytes is not 413, one more is:
  title `Payload Too Large`, detail `Body must be at most 10 MB.` Check AC-10 and AC-11 against legacy (:7001) first, and delete what you create there.
- `JakartaNamespaceTest`: add the AC-1 test (`jakarta/(ejb|ws/rs|enterprise|inject)/`, also with dots). Remove `descriptors_use_jakarta_namespaces`: its files no longer exist.
  `JsonBodyTest` and `JavaVersionTest` stay as they are.

**T2.**
- POM: `spring-boot-starter-parent` 4.2.0, `jar`, Java 21, `finalName` gps. `spring-boot-starter-webmvc`, `spring-boot-starter-data-jpa`, `postgresql` (Boot's version), `parsson` 1.1.9 (compile),
  `commons-io` 2.11.0 with its comment; for tests `spring-boot-starter-test` and `h2`. Keep the UTC `argLine`. Until T5, also the EJB, JAX-RS and CDI API jars as `provided`, so the old code compiles.
  Confirm every version on Maven Central.
- `com.example.gps.GpsApplication`: main class with the global rollback rule.
- `application.yml`: the four `DB_*` variables with the defaults in `configure.cli`; pool 2 to 20, connection timeout 10 s; `ddl-auto: none`; **`open-in-view: false`**, or it hides a missing `JOIN FETCH`;
  **`spring.web.resources.add-mappings: false`**, or PUT with a malformed id answers 405; `spring.servlet.multipart.enabled: false`, or a bad multipart body isn't 415;
  `gps.cors.origins: http://localhost:5173`; exclude `ErrorMvcAutoConfiguration`, so there is no `/error` page. No `driver-class-name`: the tests use H2.
- Dockerfile: the build stage also copies `db/`. Keep the `reports` stage. Runtime is `eclipse-temurin:21-jre` with `curl` (health check), a non-root user, port 8080 and `-Duser.timezone=UTC`.
- Delete `server/`, `webapp/` and `persistence.xml`.

**T3.** `@Service`; `@Transactional` where the EJB default applied; `SUPPORTS` where it is now. Use plain `@PersistenceContext`: the unit name `gps` is gone. Inject `DeviceService` through the constructor.
`ServiceException` only loses its annotation. Don't use `@Repository`: it translates exceptions, and `flush` catches `PersistenceException`. Don't touch lock order, queries or `isDuplicateImei`.

**T4.** Public methods of the services don't change.
- `@RestController` with `produces` JSON on the class, and the GUID pattern in the path. No `consumes`: `JsonBody.read(String contentType, InputStream body, String malformed)` decides, and an unreadable
  content type is **400 with the usual error** (changed after approval, from 415: legacy answers 400; a readable type that isn't JSON stays 415). `JsonBody.date(JsonObject, String)` keeps its signature. Read at most one byte over the limit, still through `IOUtils`.
- `limit` comes from `request.getParameter`. `@RequestParam` turns an empty value into 50 and joins repeated ones. `Location` stays an absolute URL.
- `HttpProblem` becomes an unchecked exception that carries the response. One `@RestControllerAdvice` replaces the mappers: `ServiceException` and `HttpProblem` as today; Spring's own `ErrorResponse` exceptions
  keep their status and headers (`Allow`) with no body; anything else is logged and becomes 500.
- `CorsFilter` stays a servlet filter, first in order, with its origins from `gps.cors.origins`. Don't use `@CrossOrigin`: it misses the errors. Spring's `UrlHandlerFilter` handles trailing slashes.
- Delete the JAX-RS `web/GpsApplication`.

**T5.** Works alone, so it may use the compose stack. Remove the three temporary APIs. Run the commands of the two modern gates from `gates.json`. Then take the `rollbackOn` rule out in a scratch copy and confirm
that the AC-3 test fails. Last, compare both apps with the M3b script, `C:\Users\dev\AppData\Local\Temp\claude\s\723100436594\scratchpad\rv\diff.mjs` (about 430 paired requests; write a new one there if it is gone).
Fix any difference that isn't in `docs/differences.md` if that is cheap; report the rest with both answers.

## Behaviour differences
None expected for the web map or the simulator. In `docs/differences.md`:

| Entries | After this change |
|---|---|
| 1, 3, 4, 5 | Still true: they come from Java 21 |
| 2, 6 | Still true, because Parsson stays. With Jackson they would need new text |
| 7 | Status and `Allow` should stay, now from Spring. The text body goes. T5 confirms, also for a preflight from another origin |
| 8 | **Changes.** Proposed: legacy `500 with a normal error`, modern `413 with a normal error`. Reason: Tomcat has no such limit, so the app sets it |

Only a hand-written client could notice these, which T5 checks: URLs that Tomcat rejects itself (`%zz`, `//`), `TRACE` and `HEAD`, unusual `Accept` and `Content-Type` values, dates before 1582
(new JDBC driver), and a body far over 10 MB, where Tomcat may close the connection before the client reads the 413. Any that differ are proposed and wait for the merge.

## Risks and assumptions
- **H2 is not PostgreSQL.** The AC-4 unit test also needs H2 to name `UQ_DEVICE_IMEI` in its error; I expect it does. If not, T1's test is wrong, not the service: report it.
- **`Parallel` tests depend on timing.** A pass is strong evidence, not proof. Reviewers should read T3's locks line by line.
- **Removing a test** (`descriptors_use_jakarta_namespaces`) is deliberate: what it checked is deleted. The human sees it here.
- Spring and Boot details above come from memory, apart from the versions given with the task. If one is wrong, the implementer keeps the behaviour and reports the correction.
- The misleading `25P02` log line on a duplicate `PUT` may remain. Clients don't see it.
- After the merge, the orchestrator updates decision 8 in `docs/architecture.md`, the README status and `docs/parity.md` (rollback now has a test).
