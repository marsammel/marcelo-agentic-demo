# What "the same" means

`parity/` holds 38 black-box tests that know a base URL and nothing else. An app has parity when all of them pass.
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
