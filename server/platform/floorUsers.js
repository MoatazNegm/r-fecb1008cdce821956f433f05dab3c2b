// Floor roles and the users who work SOPs on the floor (shared backend platform).
// Moved verbatim from the former single server/index.js (v2.6.72, lines 6522-6531).
const { masterDb } = require('../db');
// v2.4.25: the floor users (read once per sweep) and the persons assigned to an SOP: its role (or any floor role for
// 'All Roles') and the SOP inside their assigned plants/lines/products. A role-less SOP has no assignee (note nref67: it is
// shown to no floor user until the admin gives it a role).
const SOP_FLOOR_ROLES = ['Machine Operator', 'Maintenance Technician', 'Supervisor'];
const SOP_PROCESS_TYPES = ['standard_work', 'autonomous_maintenance', 'changeover', 'handover', 'tpm', 'safety', 'quality', 'kaizen'];
function sopFloorUsers() {
  const pj = v => { try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { return undefined; } };
  let rows = [];
  try { rows = masterDb.prepare('SELECT username, role, site, plants, lines, products, active FROM users').all(); } catch (e) { rows = []; }
  // v2.6.48 (note nref63): a deactivated account is never a required signer / assignee
  return rows.filter(u => SOP_FLOOR_ROLES.includes(u.role) && !(u.active === 0 || u.active === '0'))
    .map(u => ({ username: u.username, role: u.role, site: u.site, plants: pj(u.plants), lines: pj(u.lines), products: pj(u.products) }));
}

module.exports = { SOP_FLOOR_ROLES, SOP_PROCESS_TYPES, sopFloorUsers };
