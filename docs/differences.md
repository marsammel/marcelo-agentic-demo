# Approved behaviour differences

Every known difference between the legacy and modern apps. If it isn't here, it's a bug.

| # | Behaviour | Legacy | Modern | Why it's accepted | Approved |
|---|---|---|---|---|---|
| 1 | Order of `/api/positions/latest` when names differ only by case in some rare scripts, such as Georgian, Cherokee and Deseret | Case matters | Case is ignored | Java 21 has newer Unicode rules, and .NET gives the same result as Java 21. Latin and Cyrillic are the same on both | Marcelo, 29 Dec 2026 |
| 2 | JSON nested thousands of levels deep | 500 with an HTML page from about 2,000 levels | 400 with a normal error at 2,000; still 500 at some greater depth | The limit depends on the size of the stack and moves between runs. No real client sends this | Marcelo, 29 Dec 2026 |
| 3 | Text of some very large or very small numbers | `9.999999999999999E+22` | `1.0E+23` | The value is the same. Since Java 19, the shortest form is written | Marcelo, 29 Dec 2026 |
