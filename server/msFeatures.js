'use strict';
// STUB (do not edit). Optional feature hooks. calendarFor(): the plant calendar checker; in this slice no day or slot
// is excluded (checker.any = false). Contract: contracts/helpers.md
function calendarFor() { const c = () => false; c.any = false; c.day = () => false; return c; }
function shiftNoAt() { return 1; }
module.exports = { calendarFor, shiftNoAt };
