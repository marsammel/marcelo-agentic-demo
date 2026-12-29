# Approved behaviour differences

Every known difference between the legacy and modern apps. If it isn't here, it's a bug.

| # | Behaviour | Legacy | Modern | Why it's accepted | Approved |
|---|---|---|---|---|---|
| 1 | Order of `/api/positions/latest` when names contain certain rare letters (listed below) | Case matters | Case is ignored | Java 21 has newer Unicode rules. .NET ignores case in every pair we tried | Marcelo, 29 Dec 2026 |
| 2 | JSON nested thousands of levels deep | 500 with an HTML page from about 2,000 levels | 400 with a normal error at 2,000; still 500 at some greater depth | The limit depends on the size of the stack and moves between runs. No real client sends this | Marcelo, 29 Dec 2026 |
| 3 | Text of some very large or very small numbers | `9.999999999999999E+22` | `1.0E+23` | The value is the same. Since Java 19, the shortest form is written | Marcelo, 29 Dec 2026 |
| 4 | Numbers with an exponent just above 2147483647, such as `1e2147483648` | 500 | Read as a number: 400 if out of range, 202 if it equals zero | Java 21 reads them correctly, and .NET gives the same answers. Much larger exponents still give 500 on both. No real client sends this | Marcelo, 29 Dec 2026 |
| 5 | Digits in Sinhala and Myanmar script in `?limit=` | 400 | Read as a number | Same cause as entry 1: Java 21 has newer Unicode tables. No real client sends this | Marcelo, 29 Dec 2026 |

**Entry 1, exactly.** We compared every letter that has an upper or lower case form on JDK 8 and JDK 21.
- Affected: Georgian, Cherokee, Deseret, Osage, Adlam, Glagolitic, Old Hungarian, Vithkuqi, Warang Citi, Medefaidrin, and a few rare Latin, Cyrillic and Greek letters.
- Not affected: English, Spanish and other European letters with accents, and the standard Russian and Greek alphabets.
