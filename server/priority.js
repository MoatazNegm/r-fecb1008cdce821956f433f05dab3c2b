'use strict';
// STUB (do not edit). Priority labels; not used by the route of this slice. Contract: contracts/helpers.md
function isCriticalOrHigh(p) { return /^(critical|high)/i.test(String(p || '')); }
module.exports = { isCriticalOrHigh };
