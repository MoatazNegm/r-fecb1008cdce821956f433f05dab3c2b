# Contract: web app stand-in (harness/miniApp.js)

Same route API as the usual Node.js web framework: `app.get(path, ...handlers)`, `app.use(fn)`, handlers `(req, res, next)`.
`req.query`, `req.params`, `req.headers`, `req.body`, `req.user`; `res.status(code)`, `res.json(obj)`, `res.send(x)`,
`res.setHeader`, `res.getHeader`. An exception or a rejected promise in a handler answers 500.

Tests call a route in-process, no network:
```js
const { createAppForTests, as, asKey } = require('../harness/buildApp');
const x = createAppForTests();            // fresh in-memory database with harness/fixtures.js
const r = await x.app.inject({ url: '/api/sops/compliance?site=Plant%20A', headers: as('opA1') });
// r = { status, headers, text, json }
x.rows('sop_compliance_logs');            // stored rows of a table, insertion order
createAppForTests(myData);                // same, with your own data object (same shape as harness/fixtures.js)
```
`x.app.routes()` lists the registered routes.
