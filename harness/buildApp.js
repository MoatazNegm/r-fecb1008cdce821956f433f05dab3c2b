'use strict';
// STUB (do not edit). Builds the app the way the real server wires it, reduced to this slice: a fresh in-memory
// database (harness/schema.js) filled with harness/fixtures.js, the sign-in middleware (sets req.user), then the route
// module's register(app). Needs Node.js 22.13 or later (built-in node:sqlite, no packages, no network).
// Contracts: contracts/webApp.md, contracts/signIn.md, contracts/database.md
process.env.TZ = 'UTC';
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { createApp } = require('./miniApp');
const schema = require('./schema');
const fixtures = require('./fixtures');
const ROOT = path.join(__dirname, '..');
const MODULE = path.join(ROOT, 'features/sops/server/index.js');

function insertRows(d, table, rows) {
  for (const r of rows || []) {
    const cols = Object.keys(r);
    d.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map(c => r[c] === undefined ? null : r[c]));
  }
}
const parseList = v => { if (v == null) return undefined; try { const j = JSON.parse(v); return Array.isArray(j) ? j : undefined; } catch (e) { return undefined; } };
// the signed-in user object the real sign-in builds from a stored user row
function userOf(d, username) {
  const row = d.prepare('SELECT * FROM users WHERE username = ? AND COALESCE(active, 1) = 1').get(username);
  if (!row) return null;
  const u = { id: row.id, username: row.username, role: row.role, name: row.name, site: row.site };
  for (const k of ['plants', 'lines', 'products']) { const l = parseList(row[k]); if (l) u[k] = l; }
  return u;
}

// data: fixtures to load (default harness/fixtures.js); returns { app, db, mod, rows }
function createAppForTests(data) {
  const d = new DatabaseSync(':memory:');
  d.exec(schema);
  require('../server/db').__use(d);
  data = data || fixtures;
  for (const t of Object.keys(data)) insertRows(d, t, data[t]);
  const app = createApp();
  // Sign-in stand-in. `Authorization: Bearer fixture:<username>` = signed in with a login; `Bearer fixturekey:<username>`
  // = signed in with an access key of that user (req.user.via_apikey = true). Role, plant, plants, lines and products
  // always come from the stored, active user row. Anything else: not signed in (req.user = null).
  app.use((req, res, next) => {
    req.user = null;
    const m = String(req.headers['authorization'] || '').match(/^Bearer (fixture|fixturekey):(.+)$/);
    if (m) {
      req.user = userOf(d, m[2]);
      if (req.user && m[1] === 'fixturekey') req.user.via_apikey = true;
    }
    next();
  });
  delete require.cache[MODULE];
  const mod = require(MODULE);
  mod.register(app);
  // test helper: rows of a table (optional WHERE text and parameters), in insertion order
  const rows = (table, where, ...p) => d.prepare(`SELECT * FROM ${table}${where ? ' WHERE ' + where : ''} ORDER BY rowid`).all(...p).map(r => ({ ...r }));
  return { app, db: d, mod, rows };
}
const as = username => ({ authorization: `Bearer fixture:${username}` });
const asKey = username => ({ authorization: `Bearer fixturekey:${username}` });
module.exports = { createAppForTests, as, asKey, fixtures };
