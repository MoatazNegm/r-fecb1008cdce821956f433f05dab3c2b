# Contract: database (server/db.js, harness/schema.js, harness/fixtures.js)

`server/db.js` forwards `prepare(sql).get/all/run(...)` and `exec(sql)` to the in-memory database of the running test.
`getShiftSchedule(start, hours, now)` is a simplified shift clock with the original answer shape.

## Table `sop_compliance_logs` (one row = one person's answer for one check window)
Columns used: `id` (ascending = newer), `log_id`, `sop_id`, `site`, `line`, `product`, `assigned_role` (role the check is
for), `operator_id` (the person the row belongs to), `status` (`COMMITTED_ON_TIME` = confirmed in time,
`MISSED_DEADLINE` = window closed without a confirm), `window_start`, `window_end`, `checked_at`, `notes`.
`operator_id = 'SYSTEM'`: a missed window written for nobody in particular (older rows); it is shared by everyone of
its `assigned_role`.

Fixture rows:

| log_id | check | plant / line | assigned_role | operator_id | status |
|---|---|---|---|---|---|
| R-01 | P-1 | A / Line 1 | Machine Operator | opA1 | confirmed |
| R-02 | P-1 | A / Line 1 | Machine Operator | opA2 | missed |
| R-03 | P-1 | A / Line 1 | Machine Operator | opA2 | confirmed |
| R-04 | P-1 | A / Line 1 | Machine Operator | SYSTEM | missed |
| R-05 | P-1 | A / Line 1 | Machine Operator | opA1 | missed |
| R-06 | P-2 | A / Line 1 | Maintenance Technician | techA1 | confirmed |
| R-07 | P-2 | A / Line 1 | Maintenance Technician | techA2 | confirmed |
| R-08 | P-2 | A / Line 1 | Maintenance Technician | SYSTEM | missed |
| R-09 | P-3 | A / Line 2 | Machine Operator | opA3 | confirmed |
| R-10 | P-4 | B / Line 3 | Machine Operator | opB1 | confirmed |
| R-11 | P-4 | B / Line 3 | Machine Operator | opB1 | missed |
| R-12 | P-5 | A / Line 1 | Supervisor | supA1 | confirmed |
| R-13 | P-6 | A / Line 1 | All Roles | opA2 | confirmed |
| R-14 | P-6 | A / Line 1 | All Roles | opA1 | confirmed |

Other tables: `users` (no password or key column), `standard_work_instructions` (the checks P-1..P-6),
`master_lines`, `master_products`, `master_retire_periods`, `system_settings`, `andons`.
