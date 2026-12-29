# M2b Fix what the M1 and M2 reviews found

## Goal
The parity suite notices the breaks that the M1 review got past it, and the legacy app gives correct answers when requests arrive at the same time.
Then legacy can be tagged `legacy-baseline` and frozen. Reports: `docs/reviews/M1-review-1.md` and `docs/reviews/M2-review-1.md`.

## Approach
1. Commit 1, `parity/`: nine new tests, and more cases in existing ones. Each one is proven on the .NET app first.
2. Commit 2, `legacy/`: ingest, update and delete take one exclusive lock per device, always in id order. Today ingest takes a shared lock in request order,
   and update and delete take none.
3. Commit 3, docs: both reports, the new test count, and the gaps we accept.

Tried in a scratch copy on 29 Dec. The .NET app passes all 47 tests. Unfixed legacy fails the four `Parallel` tests; fixed legacy passes 47 of 47, three times in a row.

## Out of scope
- M1 major 3, the allow rule in `.claude/settings.json`: a protected file, so the human changes it
- Adding the reviewer's 8 breaks to `scripts/mutants.mjs`: also protected
- Minor findings that have no fix here. They are listed as known gaps in `docs/parity.md`:
  500 for very deep JSON, for `1e99999999999` and for a NUL character in a name; dates before October 1582 stored some days off; `24:00:00` accepted;
  a name made only of non-breaking spaces accepted; an error in the log for a preflight from an unknown origin; 406 for `Accept: application/xml`; timestamps without an offset read as UTC
- A gate for the web tests (M2 minor 8): `gates.json` is protected
- `modern/`, which is M3a

## Acceptance criteria
- **AC-1** If a position has a null in a required field, a wrongly typed field, or text after the JSON, then the app shall answer 400 and store nothing.
- **AC-2** If a position has an invalid value and an unknown device, then the app shall report the invalid value.
- **AC-3** When the web app sends a PUT or DELETE preflight, or receives an error, the app shall send the CORS headers the browser needs.
- **AC-4** The app shall accept `application/json` with a charset, and answer 404 to a PUT with a malformed id.
- **AC-5** When batches name the same devices in different orders at the same time, the app shall store all of them.
- **AC-6** When batches for one device arrive at the same time, the app shall keep only its last 200 positions.
- **AC-7** When a device is deleted while other requests use it, the app shall delete it, and shall answer the others with success or 404, never 500.

## Evidence
| AC | Test |
|---|---|
| AC-1 | `Ingest.rejects_nulls_and_wrong_types_without_storing_anything` |
| AC-2 | `Ingest.checks_the_values_before_the_device` |
| AC-3 | `Cors.the_web_app_can_edit_and_delete`, `Cors.the_web_app_can_read_errors` |
| AC-4 | `Devices.json_content_type_may_name_a_charset`, `Devices.malformed_id_is_404_not_400` |
| AC-5 | `Parallel.batches_naming_devices_in_any_order_all_succeed` |
| AC-6 | `Parallel.batches_keep_only_the_last_200_positions` |
| AC-7 | `Parallel.a_device_can_be_deleted_while_it_reports`, `Parallel.a_lost_race_with_a_delete_is_not_a_server_error` |

## Behaviour differences
None between legacy and modern: modern doesn't exist yet.

## Risks and assumptions
- Requests that write to the same device now wait for each other. Each waiting request holds one of the 20 database
  connections, so more than about 20 simultaneous writes to one device also slow down the others. They get slower, not wrong.
- The `Parallel` tests depend on timing, so a pass is strong evidence, not proof. They repeat each race 8 to 20 times.
- The gates in phase 3 run the suite against legacy only. The .NET proof is run by hand and recorded in the commit message.
