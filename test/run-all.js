'use strict';
// Runs every test/*.test.js. A test file exports an array of { name, fn } (fn may be async and throws on failure).
// Prints one line per test and a summary "N of M passed"; exit code 1 when any fails.
const fs = require('fs'), path = require('path');
(async () => {
  let pass = 0, total = 0;
  for (const f of fs.readdirSync(__dirname).filter(n => n.endsWith('.test.js')).sort()) {
    for (const t of require(path.join(__dirname, f))) {
      total++;
      try { await t.fn(); pass++; console.log(`PASS ${f} :: ${t.name}`); } catch (e) { console.log(`FAIL ${f} :: ${t.name} :: ${e && e.message}`); }
    }
  }
  console.log(`${pass} of ${total} passed`);
  process.exit(pass === total ? 0 : 1);
})();
