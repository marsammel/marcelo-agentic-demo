# What "the same" means

`parity/` holds 47 black-box tests that know a base URL and nothing else. An app has parity when all of them pass.
Proof that the suite can fail: [parity-proof.md](parity-proof.md).

**Why Node and not JUnit:** the judge shares no code, build or JDK with either Java app, and the Mac needs nothing extra to run it.

| Aspect | Rule |
|---|---|
| Status codes, JSON fields and values, explicit nulls | Exactly equal |
| Error `title`, `status`, `detail` | Exactly equal, because the web app shows `detail` to the user |
| Error `type`, `traceId` | Not compared: framework details |
| Timestamps | Same millisecond, and always with an offset. Text and extra decimals may differ |
| `Location` | May be relative or absolute; must lead to the device |
| Order of JSON fields | Not compared |
| Body of a 404 for a malformed id, a 405, or `limit=abc` | Only the status: .NET sends no body |

## Known gaps
These aren't tested, so parity says nothing about them:
- .NET ignores case in field names and accepts numbers written as strings. No client uses either.
- .NET returns the offset the device sent (`-06:00`). The suite only requires the same instant.
- Bodies over the server's size limit (413), and character sets other than UTF-8.
- Two requests that register the same IMEI at the same moment. The .NET app can accept both.
- Speed under load, and what survives a restart. The .NET app forgets everything; the Java apps use a database.

Found by the [M2 review](reviews/M2-review-1.md). The legacy app differs from .NET here, and we left it that way:
- It answers 500 to JSON nested thousands of levels deep, to `1e99999999999` as a number, and to a NUL character in a name. .NET answers 400, 400 and 201.
- It returns dates before 15 October 1582 some days off: `0001-01-01` comes back as `0001-01-03`.
- It accepts `24:00:00` as the next midnight. .NET answers 400.
- It accepts a name made only of non-breaking spaces. .NET trims them and answers 400.
- It answers 406 to `Accept: application/xml`. .NET sends JSON.
- It reads a timestamp without an offset as UTC. .NET uses the server's time zone.

Two more things the suite can't show:
- Turning off the rollback in `@ApplicationException(rollback = true)` fails no test. The Spring version needs its own test for this.
- A preflight from an unknown origin is refused correctly, but legacy logs it as an unexpected error.

The `Parallel` tests repeat each race several times. They depend on timing, so a pass is strong evidence and not proof.
