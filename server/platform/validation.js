'use strict';
// STUB (do not edit). Input checks; not used by the route of this slice. Contract: contracts/helpers.md
function strictNum(v) { const n = Number(v); return Number.isFinite(n) ? n : null; }
function badText(v, max) { return v !== undefined && v !== null && (typeof v !== 'string' || v.length > (max || 200)); }
function refuseNotText() { return false; }
module.exports = { badText, refuseNotText, strictNum };
