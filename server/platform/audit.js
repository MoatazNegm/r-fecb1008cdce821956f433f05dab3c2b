'use strict';
// STUB (do not edit). Change log writer; not used by the route of this slice (it only reads). Contract: contracts/helpers.md
function logAudit() { throw new Error('logAudit: the route of this slice must not write'); }
function auditSnapshot(row) { return row ? { ...row } : null; }
module.exports = { auditSnapshot, logAudit };
