# History list slice

A small, self-contained part of a larger Node.js server: one read-only route that answers a signed-in user with a
summary of his routine checks, the checks open now, and a history list of earlier check records.

- Run the tests: `npm test` (Node.js 22.13 or later; no packages, no network; an in-memory database is built for every test).
- Your job: `TASK.md`.
- How the parts outside this slice behave: `contracts/`.
- Files marked `STUB` or `REDUCED COPY` stand in for code that is not part of this slice; do not edit them.
