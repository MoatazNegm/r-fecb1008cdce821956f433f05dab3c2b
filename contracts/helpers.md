# Contract: helpers used by the route module

- `server/scope.js` (REDUCED COPY of a shared file, do not edit): `scopedDb(req, res)` returns a reader whose `prepare(sql)`
  replaces each scoped table in `FROM`/`JOIN` (here: `sop_compliance_logs`, `standard_work_instructions`, `andons`) by its
  in-scope rows. Floor roles: their assigned plant/lines/products, narrowed by the selection in the query
  (`?site=&line=&product=`); a selection outside the assignment answers 403. Managers and admins: everything, narrowed by
  their selection. `inAssignment(user, row)`: is a plant/line/product inside the user's assignment.
- `server/platform/masterScope.js` (shared, do not edit): `sopInUserScope(user, check)` = is a check inside a floor user's
  assignment; `retiredLine` / `retiredProduct` = retired master data.
- `server/platform/constants.js` (do not edit): `NOROLE_SYS_MISS_EXCL`, SQL that leaves out SYSTEM misses of checks with no role.
- `server/platform/floorUsers.js` (do not edit): `SOP_FLOOR_ROLES` = the three floor roles.
- Stubs (do not edit): `server/db.js`, `server/auth.js`, `server/msFeatures.js` (calendar: nothing excluded),
  `server/priority.js`, `server/platform/{audit,shifts,validation}.js` (every time is inside a shift),
  `features/{andon,production,tpm}/server/index.js` (other modules; their writers write nothing here).

## The counts in the answer (already correct, do not change)
`summary.committed_on_time` / `summary.missed_count` are counted over all in-scope rows. For `Machine Operator` and
`Maintenance Technician` they count only the caller's OWN rows plus the `SYSTEM` misses of the caller's role
(e.g. opA1: confirmed R-01, R-14 = 2; missed R-05, R-04 = 2). Supervisors, managers and admins: every in-scope row.
