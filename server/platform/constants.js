// Shared SQL fragments (shared backend platform).
// Moved verbatim from the former single server/index.js (v2.6.72, lines 10).
// v2.6.3 (note nref62): a SYSTEM MISSED_DEADLINE row of an SOP with no assigned role is never counted or shown (legacy rows)
const NOROLE_SYS_MISS_EXCL = "NOT ((operator_id IS NULL OR operator_id = 'SYSTEM') AND sop_id IN (SELECT sop_id FROM standard_work_instructions WHERE COALESCE(assigned_role, '') = ''))";

module.exports = { NOROLE_SYS_MISS_EXCL };
