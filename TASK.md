# Task: a floor user's history list must hold only his own rows

## The route
`GET /api/sops/compliance` (file `features/sops/server/index.js`, function `sopComplianceFor`) answers a signed-in user
with `{ summary, shift_schedule, active_sops, not_scheduled_message, history_log }`. `history_log` is a list of check
records (table `sop_compliance_logs`, newest first, at most 150), already limited to the caller's plant/line/product scope
by the scoped reader `SD`.

## The reported fault
A `Machine Operator` gets, in `history_log`, the rows of OTHER operators of his line (same for a `Maintenance
Technician` and other technicians). Example with the test data: opA1 gets R-02 and R-03, which belong to opA2. The counts
in `summary` of the same answer are already per person, so list and counts disagree.

## Wanted behaviour
- `Machine Operator` and `Maintenance Technician`: `history_log` holds only rows whose `operator_id` is the caller, plus
  the rows written for nobody (`operator_id = 'SYSTEM'`) whose `assigned_role` is the caller's role (the counts include
  them too). No row of another person, of any role.
  Expected with the test data: opA1 -> R-14, R-05, R-04, R-01; opA2 -> R-13, R-04, R-03, R-02; opNew -> R-04;
  techA1 -> R-08, R-06.
- The list stays newest first and keeps up to 150 of the rows the caller may see (the limit applies AFTER the person
  filter: many newer rows of a peer must not push the caller's own rows out).
- Rows are returned as stored (no field changed, added or removed).
- `Supervisor`, `Plant Manager`, `Continuous Improvement Lead`, `Admin`, `System Administrator`: unchanged (every row in
  their scope and selection, as now). Everything else in the answer (summary counts, active list, shift data): unchanged.
- The route only reads; nothing is stored.

## Steps
1. **Reproduce first, twice.** Add a test file in `test/` (e.g. `test/repro.test.js`, same style as
   `test/harness.test.js`) that asserts the wanted behaviour for opA1 (no row of opA2). Run `npm test` twice, as two
   separate runs, on the UNCHANGED code and keep both outputs. If the fault does NOT show in both runs, change NO code
   and report `NOT-REPRODUCED` with both test outputs.
2. **Only if reproduced: fix at the cause, minimal change.** You may change ONLY the history-list block of
   `features/sops/server/index.js`: from the comment `// 3. Query compliance history logs` down to and including the
   line `const historyLogs = SD.prepare(logQuery).all(...logParams);`. Do not touch anything else in that file, the
   stubs, the reduced copies, the shared files, `harness/`, `contracts/` or `README.md`; add no file outside `test/`.
3. **At least 5 new test scenarios** in `test/` (they must pass after the fix), at least:
   1. an operator sees his own rows (and the shared `SYSTEM` misses of his role) only;
   2. an operator does not see a peer's row (both directions: opA1 / opA2), also signed in with an access key;
   3. a technician sees only his own rows; an operator never sees a technician's row;
   4. a manager sees the rows of his own selection, as before (e.g. pmA with `?site=Plant%20A`; ci1 with `?site=Plant%20B`);
   5. the admin sees all rows; the supervisor still sees his team in scope;
   6. filtered list and totals stay consistent: for operators and technicians the number of `COMMITTED_ON_TIME` /
      `MISSED_DEADLINE` rows in `history_log` equals `summary.committed_on_time` / `summary.missed_count` (for a caller
      with fewer than 150 rows of his own); also with 160 newer rows of a peer (use `createAppForTests(yourData)`).
   `npm test` must end with the line `N of M passed`.
4. No secrets, keys or passwords anywhere; no network; no new packages.

## Hand back
- `REPRODUCED` (with the two failing outputs of step 1) + the patch + the final `npm test` output ending in `N of M passed`;
  or `NOT-REPRODUCED` with the two test outputs and no code change.
