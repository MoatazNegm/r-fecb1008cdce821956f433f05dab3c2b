'use strict';
// STUB (do not edit). Made-up test data. Two plants: Plant A (Line 1, Line 2) and Plant B (Line 3).
// Contract: contracts/database.md (who is who, which record belongs to whom).
const J = v => JSON.stringify(v);
const u = (username, role, site, lines, products, extra) => Object.assign({ username, name: username, role, site,
  plants: site ? J([site]) : null, lines: lines ? J(lines) : null, products: products ? J(products) : null, active: 1 }, extra || {});
const users = [
  u('opA1', 'Machine Operator', 'Plant A', ['Line 1'], ['PRD-A']),
  u('opA2', 'Machine Operator', 'Plant A', ['Line 1'], ['PRD-A']),   // same plant, line and product as opA1
  u('opNew', 'Machine Operator', 'Plant A', ['Line 1'], ['PRD-A']),  // same scope, has no record of his own
  u('opA3', 'Machine Operator', 'Plant A', ['Line 2'], ['PRD-B']),
  u('opB1', 'Machine Operator', 'Plant B', ['Line 3'], ['PRD-C']),
  u('techA1', 'Maintenance Technician', 'Plant A', ['Line 1'], ['PRD-A']),
  u('techA2', 'Maintenance Technician', 'Plant A', ['Line 1'], ['PRD-A']),
  u('supA1', 'Supervisor', 'Plant A', ['Line 1'], ['PRD-A']),
  u('supB1', 'Supervisor', 'Plant B', ['Line 3'], ['PRD-C']),
  u('pmA', 'Plant Manager', 'Plant A', null, null),
  u('ci1', 'Continuous Improvement Lead', 'Plant A', null, null),
  u('admin1', 'Admin', 'Plant A', null, null),
  u('sysadmin', 'System Administrator', null, null, null),
  u('opGone', 'Machine Operator', 'Plant A', ['Line 1'], ['PRD-A'], { active: 0 })
];
const master_lines = [
  { site_name: 'Plant A', name: 'Line 1', active: 1 }, { site_name: 'Plant A', name: 'Line 2', active: 1 }, { site_name: 'Plant B', name: 'Line 3', active: 1 }
];
const master_products = [
  { name: 'PRD-A', sku: 'PRD-A', line_name: 'Line 1', active: 1 }, { name: 'PRD-B', sku: 'PRD-B', line_name: 'Line 2', active: 1 },
  { name: 'PRD-C', sku: 'PRD-C', line_name: 'Line 3', active: 1 }
];
const sop = (sop_id, site, line, product, role, step) => ({ sop_id, site, line, product, step, title: 'Check ' + sop_id,
  description: 'Routine ' + sop_id, assigned_role: role, standard_sec: 30, critical_safety: 'None', active: 1, created_at: '2000-01-01 00:00:00' });
const standard_work_instructions = [
  sop('P-1', 'Plant A', 'Line 1', 'PRD-A', 'Machine Operator', 1),
  sop('P-2', 'Plant A', 'Line 1', 'PRD-A', 'Maintenance Technician', 2),
  sop('P-3', 'Plant A', 'Line 2', 'PRD-B', 'Machine Operator', 3),
  sop('P-4', 'Plant B', 'Line 3', 'PRD-C', 'Machine Operator', 4),
  sop('P-5', 'Plant A', 'Line 1', 'PRD-A', 'Supervisor', 5),
  sop('P-6', 'Plant A', 'Line 1', 'PRD-A', 'All Roles', 6)
];
// One record = one person's answer for one window: COMMITTED_ON_TIME (confirmed) or MISSED_DEADLINE (not confirmed).
// operator_id 'SYSTEM' = a missed window written for nobody in particular (older records), shared by the role.
let n = 0;
const rec = (sop_id, site, line, product, role, who, status, day) => {
  n++;
  const ws = `2000-01-${String(day).padStart(2, '0')}T10:00:00.000Z`, we = `2000-01-${String(day).padStart(2, '0')}T10:05:00.000Z`;
  return { log_id: 'R-' + String(n).padStart(2, '0'), sop_id, site, line, product, process_type: 'standard_work', title: 'Check ' + sop_id,
    description: 'Routine ' + sop_id, assigned_role: role, operator_id: who, window_start: ws, window_end: we, status,
    checked_at: status === 'COMMITTED_ON_TIME' ? `2000-01-${String(day).padStart(2, '0')}T10:02:00.000Z` : null,
    notes: status === 'MISSED_DEADLINE' ? 'Window closed without a confirm.' : null };
};
const A1 = ['Plant A', 'Line 1', 'PRD-A'];
const sop_compliance_logs = [
  rec('P-1', ...A1, 'Machine Operator', 'opA1', 'COMMITTED_ON_TIME', 1),        // R-01 opA1 own
  rec('P-1', ...A1, 'Machine Operator', 'opA2', 'MISSED_DEADLINE', 1),          // R-02 peer of opA1
  rec('P-1', ...A1, 'Machine Operator', 'opA2', 'COMMITTED_ON_TIME', 2),        // R-03 peer of opA1
  rec('P-1', ...A1, 'Machine Operator', 'SYSTEM', 'MISSED_DEADLINE', 3),        // R-04 shared miss of the operator role
  rec('P-1', ...A1, 'Machine Operator', 'opA1', 'MISSED_DEADLINE', 4),          // R-05 opA1 own
  rec('P-2', ...A1, 'Maintenance Technician', 'techA1', 'COMMITTED_ON_TIME', 1),// R-06 techA1 own
  rec('P-2', ...A1, 'Maintenance Technician', 'techA2', 'COMMITTED_ON_TIME', 2),// R-07 peer of techA1
  rec('P-2', ...A1, 'Maintenance Technician', 'SYSTEM', 'MISSED_DEADLINE', 3),  // R-08 shared miss of the technician role
  rec('P-3', 'Plant A', 'Line 2', 'PRD-B', 'Machine Operator', 'opA3', 'COMMITTED_ON_TIME', 1), // R-09 other line
  rec('P-4', 'Plant B', 'Line 3', 'PRD-C', 'Machine Operator', 'opB1', 'COMMITTED_ON_TIME', 1), // R-10 other plant
  rec('P-4', 'Plant B', 'Line 3', 'PRD-C', 'Machine Operator', 'opB1', 'MISSED_DEADLINE', 2),   // R-11 other plant
  rec('P-5', ...A1, 'Supervisor', 'supA1', 'COMMITTED_ON_TIME', 1),             // R-12 supervisor own
  rec('P-6', ...A1, 'All Roles', 'opA2', 'COMMITTED_ON_TIME', 5),               // R-13 peer of opA1 (all-roles procedure)
  rec('P-6', ...A1, 'All Roles', 'opA1', 'COMMITTED_ON_TIME', 6)                // R-14 opA1 own (all-roles procedure)
];
const system_settings = [
  { key: 'shift_start_time', value: '06:00' }, { key: 'shift_duration_hours', value: '8' }, { key: 'production_cadence_minutes', value: '30' }
];
module.exports = { users, master_lines, master_products, standard_work_instructions, sop_compliance_logs, system_settings };
