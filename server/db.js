'use strict';
// STUB (do not edit). Stand-in for the shared database module. The modules keep the object they get from require() for
// their whole life, so this object forwards every call to the database the test harness has installed
// (harness/buildApp.js calls __use()). Each test app gets a fresh in-memory database.
// Same calling style as the real driver: db.prepare(sql).run(...params) / .get(...params) / .all(...params), db.exec(sql).
// `masterDb` is the user-record database; in this slice it is the same database.
// getShiftSchedule: a simplified shift clock (same answer shape as the original). Contract: contracts/database.md
let current = null;
const need = () => { if (!current) throw new Error('no database installed (use harness/buildApp.js)'); return current; };
function getShiftSchedule(shiftStartTimeStr = '08:00', durationHours = 8, nowDate = new Date()) {
  const [h, m] = String(shiftStartTimeStr || '08:00').split(':').map(Number);
  const dur = (Number(durationHours) || 8) * 3600000;
  const a = new Date(nowDate); a.setHours(Number.isInteger(h) ? h : 8, Number.isInteger(m) ? m : 0, 0, 0);
  const idx = Math.floor((nowDate.getTime() - a.getTime()) / dur);
  const s = a.getTime() + idx * dur, e = s + dur;
  const hm = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  return {
    shift_start_time: shiftStartTimeStr,
    current_shift: { name: 'Shift 1', start_iso: new Date(s).toISOString(), end_iso: new Date(e).toISOString(), start_time: hm(s), end_time: hm(e) },
    next_shift: { name: 'Shift 2', start_iso: new Date(e).toISOString(), end_iso: new Date(e + dur).toISOString(), start_time: hm(e), end_time: hm(e + dur) },
    handover_summary: 'Shift 1 to Shift 2'
  };
}
const db = {
  prepare: sql => need().prepare(sql),
  exec: sql => need().exec(sql),
  getShiftSchedule,
  __use(d) { current = d; },
  __current: () => current
};
db.masterDb = db;
module.exports = db;
