# M3a Modern app builds and runs on Java 21

Second attempt: [the first run](../M3a-java-21/change.md) was paused until the reviews of M1 and M2 were fixed (M2b).

First slice of M3 ("build and Java 21"). `jakarta`, Spring, configuration and the vulnerable library are later slices.

## Goal
`modern/` exists as a copy of the legacy app, compiled for Java 21 and running on it, and passes the same parity suite as legacy.
It is still Java EE 8 on WildFly 26 at this point, so any difference can only come from the Java version.

## Approach
1. Commit 1: exact copy of `legacy/` to `modern/`. No edits, so the next diff shows the real change.
2. Commit 2: Java 21 in the POM and Dockerfile, `DatatypeConverter` replaced, unit tests, and `modern` (:8080) with its own `modern-db` in `compose.yml`.

`DatatypeConverter` left the JDK in Java 11. `javax.xml.datatype.DatatypeFactory` is still in it and gives the same calendar rules, so no library is added.
No OpenRewrite here: the edit is a few lines. It starts with `jakarta`, where the change is mechanical and wide.

## Out of scope
- `javax` to `jakarta`, Spring Boot, JNDI, `commons-io` 2.11.0 (stays vulnerable until its own slice)
- Any change to `legacy/` or `parity/`
- Pointing the web map and the simulator at the modern app
- Modern language features such as records

## Acceptance criteria
- **AC-1** The modern build shall produce Java 21 class files, which an older JVM refuses to load.
- **AC-2** When the parity suite runs against the modern app, the app shall pass every test, with `parity/` unchanged.
- **AC-3** When a position has a valid timestamp, the modern app shall read the same instant that `DatatypeConverter` gives on Java 8, including offsets, no offset, extra decimals, `24:00:00` and dates before 1582.
- **AC-4** If a timestamp has the right shape but is impossible, such as 30 February, then the modern app shall reject it wherever Java 8 does.

## Evidence
The expected values for AC-3 and AC-4 are recorded by running `DatatypeConverter` on JDK 8, not written by hand.
AC-2 names tests from each area; the `parity vs modern` gate requires all 47.

| AC | Test |
|---|---|
| AC-1 | `JavaVersionTest.classes_target_java_21` |
| AC-2 | `Health.returns_ok`, `Devices.create_returns_the_device_and_its_location`, `Devices.duplicate_imei_conflicts`, `Ingest.offsets_are_understood`, `Ingest.one_bad_item_does_not_reject_the_batch`, `Latest.goes_by_recorded_time_not_arrival`, `Trail.limit_defaults_to_50_and_history_is_capped_at_200`, `Parallel.batches_naming_devices_in_any_order_all_succeed`, `Parallel.batches_keep_only_the_last_200_positions` |
| AC-3 | `JsonBodyTest.reads_the_same_instants_as_java_8` |
| AC-4 | `JsonBodyTest.rejects_the_same_dates_as_java_8` |

## Behaviour differences
I expected none. The reviews found five, all from the JDK and not from our code. They are entries 1 to 5 in `docs/differences.md`, approved by the human:
the order of names with certain rare letters, the depth at which nested JSON fails, the text of some very large or small numbers, and numbers with
an exponent just above 2147483647, and digits in two scripts that the newer Unicode tables added.

## Risks and assumptions
- The two apps report the same test names. The evidence check keeps the worst result, so a test counts only if it passes on both.
- The known gaps in `docs/parity.md` are outside the suite. Compared on both apps by hand on 29 Dec with 18 requests: same answers.
  The review then found that nested JSON fails at a different depth: entry 2 in `docs/differences.md`.
- **WildFly 26 on Java 21 is a stepping stone**, not a combination to recommend. A throwaway copy ran on it on 29 Dec and passed the suite as it was then, 38 of 38. Later slices remove WildFly.
- Two copies of the code exist until the migration ends. That is intended: legacy is the reference.
