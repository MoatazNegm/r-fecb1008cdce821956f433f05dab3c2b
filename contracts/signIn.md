# Contract: sign-in (harness/buildApp.js, server/auth.js)

`Authorization: Bearer fixture:<username>` = signed in with a login; `Bearer fixturekey:<username>` = signed in with an
access key of that user (`req.user.via_apikey = true`). The user object always comes from the stored, ACTIVE user row:
`{ id, username, role, name, site, plants?, lines?, products? }` (lists parsed from JSON). Anything else: `req.user = null`.
`requireAuth`: 401 without a signed-in user.

Roles: `Machine Operator`, `Maintenance Technician`, `Supervisor` (floor roles, limited to their assigned plant, lines,
products), `Plant Manager`, `Continuous Improvement Lead` (managers), `Admin`, `System Administrator`.

Made-up users (harness/fixtures.js):

| user | role | plant | lines | products |
|---|---|---|---|---|
| opA1, opA2, opNew | Machine Operator | Plant A | Line 1 | PRD-A |
| opA3 | Machine Operator | Plant A | Line 2 | PRD-B |
| opB1 | Machine Operator | Plant B | Line 3 | PRD-C |
| techA1, techA2 | Maintenance Technician | Plant A | Line 1 | PRD-A |
| supA1 | Supervisor | Plant A | Line 1 | PRD-A |
| supB1 | Supervisor | Plant B | Line 3 | PRD-C |
| pmA | Plant Manager | Plant A | (all) | (all) |
| ci1 | Continuous Improvement Lead | Plant A | (all) | (all) |
| admin1 | Admin | | | |
| sysadmin | System Administrator | | | |
| opGone | Machine Operator, INACTIVE | Plant A | Line 1 | PRD-A |
