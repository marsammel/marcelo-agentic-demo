# Approved behaviour differences

Every known difference between the legacy and modern apps. If it isn't here, it's a bug.

| # | Behaviour | Legacy | Modern | Why it's accepted | Approved |
|---|---|---|---|---|---|
| 1 | Order of `/api/positions/latest` when names contain certain rare letters (listed below) | Case matters | Case is ignored | Java 21 has newer Unicode rules. .NET ignores case in every pair we tried | Marcelo, 29 Dec 2026 |
| 2 | JSON nested about 1,000 levels deep or more | Normal answer up to a depth that depends on the stack (about 1,500 or more), then 500 with an HTML page | 500 with a normal error from 1,000 levels | The new JSON parser has a fixed limit. No real client sends this | Marcelo, 29 Dec 2026 |
| 3 | Text of some very large or very small numbers | `9.999999999999999E+22` | `1.0E+23` | The value is the same. Since Java 19, the shortest form is written | Marcelo, 29 Dec 2026 |
| 4 | Numbers with an exponent just above 2147483647, such as `1e2147483648` | 500 | Read as a number: 400 if out of range, 202 if it equals zero | Java 21 reads them correctly, and .NET gives the same answers. Much larger exponents still give 500 on both. No real client sends this | Marcelo, 29 Dec 2026 |
| 5 | Digits in Sinhala and Myanmar script in `?limit=` | 400 | Read as a number | Same cause as entry 1: Java 21 has newer Unicode tables. No real client sends this | Marcelo, 29 Dec 2026 |
| 6 | A number written with more than about 1,100 characters, in any field | Accepted | 500 with a normal error | Limit in the new JSON parser. No real client sends this | Marcelo, 29 Dec 2026 |
| 7 | `OPTIONS` without the web app's origin | 500 | 200 with an `Allow` header; other origins are still refused | The new server answers `OPTIONS` itself | Marcelo, 29 Dec 2026 |
| 8 | Body over 10 MB | 500 with a normal error | 413 with an HTML page | The new server reports the limit. A full batch of 100 positions is far smaller | Marcelo, 29 Dec 2026 |

## Proposed (M3c), not approved yet

| # | Behaviour | Legacy | Modern | Why it would be accepted |
|---|---|---|---|---|
| 7, new text | `OPTIONS` without the web app's origin | 500 | 200 with an `Allow` header and no body; other origins are still refused | Spring answers `OPTIONS` itself |
| 8, new text | Body over 10 MB | 500 with a normal error | 413 with a normal error | Tomcat has no such limit for JSON, so the app sets it |
| 9 | Request line and headers over 64 KB, or more than about 100 headers | Accepted up to about 1 MB and about 200 headers, then 400 with no body | 400 with an HTML page | Tomcat's limits, with the size raised to 64 KB. No real client sends this |
| 10 | URLs with characters Tomcat rejects or reads differently, and `TRACE` | `[ ]` in a query: 200. A lone `%` in a query: 400. `%2F` or `%2e%2e` in the path: 404. `%zz` or `{ }` in the path, and `TRACE`: error with no body | `[ ]` in a query: 400. A lone `%`: 200. `%2F` or `%2e%2e`: 400. The others keep their status. Tomcat's own errors have an HTML body and no `Vary` or CORS headers | The new server checks URLs before the app sees them. No real client sends this |
| 11 | Unusual `Accept` and `Content-Type` values, the `Allow` header, and a badly encoded `?limit=` | Unreadable `Accept` or `Content-Type`: 400 with HTML. `application/json ;charset=...` (space before the semicolon) and `*/json`: 415. A charset in `Accept` is ignored; the answer is UTF-8. `Allow` on a 405 includes `HEAD` and `OPTIONS`. `?limit=%zz`: 400 with no body | Unreadable `Accept`: 406 with no body. Unreadable `Content-Type`: 400 with a normal error. Those two types: read as JSON or 400. The answer uses the charset in `Accept`, and characters it lacks become `?`. A 406 also carries an `Accept` header. `Allow` omits `HEAD` and `OPTIONS`. `?limit=%zz`: 400 with a normal error | Spring parses these. No real client sends them |

**Entry 1, exactly.** We compared every letter that has an upper or lower case form on JDK 8 and JDK 21.
- Affected: Georgian, Cherokee, Deseret, Osage, Adlam, Glagolitic, Old Hungarian, Vithkuqi, Warang Citi, Medefaidrin, and a few rare Latin, Cyrillic and Greek letters.
- Not affected: English, Spanish and other European letters with accents, and the standard Russian and Greek alphabets.
