'use strict';
// Smoke tests of the slice harness (they pass before and after the change). Run: npm test  (or node test/run-all.js)
const assert = require('assert');
const { createAppForTests, as } = require('../harness/buildApp');
const URL_C = '/api/sops/compliance';
const ids = r => r.json.history_log.map(l => l.log_id).sort();
module.exports = [
  { name: 'route is registered', fn: () => {
    const x = createAppForTests();
    assert.deepStrictEqual(x.app.routes(), ['GET /api/sops/compliance']);
  } },
  { name: 'not signed in: 401', fn: async () => {
    const x = createAppForTests();
    assert.strictEqual((await x.app.inject({ url: URL_C })).status, 401);
  } },
  { name: 'inactive user: 401', fn: async () => {
    const x = createAppForTests();
    assert.strictEqual((await x.app.inject({ url: URL_C, headers: as('opGone') })).status, 401);
  } },
  { name: 'answer shape: summary, active list, history list', fn: async () => {
    const x = createAppForTests();
    const r = await x.app.inject({ url: URL_C, headers: as('admin1') });
    assert.strictEqual(r.status, 200);
    for (const k of ['summary', 'shift_schedule', 'active_sops', 'history_log']) assert.ok(k in r.json, k);
    assert.ok(Array.isArray(r.json.history_log));
  } },
  { name: 'admin sees every record', fn: async () => {
    const x = createAppForTests();
    const r = await x.app.inject({ url: URL_C, headers: as('admin1') });
    assert.strictEqual(r.json.history_log.length, 14);
  } },
  { name: 'operator selecting a line outside his assignment: 403', fn: async () => {
    const x = createAppForTests();
    assert.strictEqual((await x.app.inject({ url: URL_C + '?line=Line%202', headers: as('opA1') })).status, 403);
  } },
  { name: 'operator never sees records of another plant', fn: async () => {
    const x = createAppForTests();
    const r = await x.app.inject({ url: URL_C, headers: as('opA1') });
    assert.ok(!ids(r).includes('R-10') && !ids(r).includes('R-11'));
  } },
  { name: 'operator own counts: 2 confirmed, 2 missed (own rows plus the shared miss of his role)', fn: async () => {
    const x = createAppForTests();
    const s = (await x.app.inject({ url: URL_C, headers: as('opA1') })).json.summary;
    assert.strictEqual(s.committed_on_time, 2);
    assert.strictEqual(s.missed_count, 2);
  } }
];
