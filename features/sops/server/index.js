// Part nref40: backend module of the feature.
// Feature folder: features/sops (ui = nref41 pages).
// Moved verbatim from the former single server/index.js (v2.6.72, lines 5593-5747, 6430-6518, 6534-6553, 6557-6656, 6708-7378).
// register(app) adds the routes; server/index.js calls it at the place these routes always had in the route order.
const crypto = require('crypto');
const { requireAuth, requireRole } = require('../../../server/auth');
const { inAssignment, scopedDb } = require('../../../server/scope');
const db = require('../../../server/db');
const { getShiftSchedule } = require('../../../server/db');
const ms = require('../../../server/msFeatures');
const { isCriticalOrHigh } = require('../../../server/priority');
const { andonRaiserRole, sweepAndonSla } = require('../../andon/server');
const { finalizeStagedProduction, sweepMissedProduction } = require('../../production/server');
const { sweepTpmDue, tpmOrderState } = require('../../tpm/server');
const { auditSnapshot, logAudit } = require('../../../server/platform/audit');
const { NOROLE_SYS_MISS_EXCL } = require('../../../server/platform/constants');
const { SOP_FLOOR_ROLES, SOP_PROCESS_TYPES, sopFloorUsers } = require('../../../server/platform/floorUsers');
const { lineHitAny, retiredInWindow, retiredLine, retiredProduct, sopInUserScope } = require('../../../server/platform/masterScope');
const { inSiteShift, planAt, shiftPlans } = require('../../../server/platform/shifts');
const { badText, refuseNotText, strictNum } = require('../../../server/platform/validation');

// --------------------------------------------------------------------------
// SOP SLOT WINDOWS (v2.4.0): windows open at every SLOT start on the wall-clock grid
// (00:00, 00:30, ... for a 30 min frequency; shift start for shift SOPs) and stay open for
// duration_window_mins (default 5, never longer than the slot). Commit time does not move the slot.
// --------------------------------------------------------------------------
function isShiftSop(s) {
  return s.frequency_type === 'shift' || s.frequency_type === 'per_shift' || s.frequency_type === 'once_per_shift' ||
    String(s.frequency_value || '').toLowerCase().includes('shift') || (s.process_type || '').toLowerCase().includes('handover');
}
// v2.6.53 (note nref55): a Kaizen SOP is ONE-TIME per task: one window from the
// SOP's creation for as long as the task runs (the SOP ends when the project leaves the task's stage), acknowledged once,
// no shift slots and never a missed window; the task's due date is shown as an 'overdue' badge only
const KAIZEN_ONCE_MS = 10 * 366 * 86400000;
const isKaizenSop = s => !!s && String(s.process_type || '') === 'kaizen';
// v2.6.64 (note nref57): the SOP slot clock of a plant WITH its own time zone runs in that zone:
// frequency slots count from PLANT midnight and a shift / handover SOP's slot is the plant-zone shift (msTime.zonedShiftSchedule,
// real 7 / 9 h on DST days). A plant without a zone (or a shift plan that does not tile the day) keeps the server clock, unchanged.
// Memo per (site, instant): the sweep asks for every SOP of a plant at the same instant.
const sopZoneMemo = new Map();
function sopPlantClock(site, nowMs, startStr, durHours) {
  if (!site) return null;
  const key = `${site}|${nowMs}|${startStr}|${durHours}`;
  if (sopZoneMemo.has(key)) return sopZoneMemo.get(key);
  let v = null;
  try {
    const T = require('../../site-time/server/msTime');
    const tz = T.plantZone(site);
    if (tz) v = { tz, midMs: T.zoneMidnightMs(nowMs, tz, 0), sched: T.zonedShiftSchedule(site, startStr, durHours, nowMs) };
  } catch (e) { v = null; }
  if (sopZoneMemo.size > 500) sopZoneMemo.clear();
  sopZoneMemo.set(key, v);
  return v;
}
function sopSlotInfo(s, nowMs, cadenceMinutes, shiftSchedule, shiftDurationHours) {
  const pc = !isKaizenSop(s) ? sopPlantClock(s && s.site, nowMs, (shiftSchedule && shiftSchedule.shift_start_time) || '08:00', Number(shiftDurationHours) || 8) : null;
  if (pc && pc.sched && isShiftSop(s)) shiftSchedule = pc.sched; // plant-zone shift
  if (isKaizenSop(s)) {
    const c = sopCreatedMsOf(s);
    const kMs = Number.isFinite(c) ? c : Date.parse('2026-01-01T00:00:00.000Z');
    const kEnd = kMs + KAIZEN_ONCE_MS;
    const kMin = Math.round(KAIZEN_ONCE_MS / 60000);
    return { slotMs: kMs, windowEndMs: kEnd, open: nowMs >= kMs - 5000 && nowMs < kEnd, cadMin: kMin, winMin: kMin, closedStartMs: kMs - KAIZEN_ONCE_MS, closedEndMs: kMs,
      slotStart: new Date(kMs).toISOString(), windowEnd: new Date(kEnd).toISOString(), nextSlotStart: new Date(kEnd).toISOString(), kaizen_once: true };
  }
  let slotMs;
  let cadMin;
  if (isShiftSop(s)) {
    cadMin = Math.round((Number(shiftDurationHours) || 8) * 60);
    slotMs = new Date(shiftSchedule.current_shift.start_iso).getTime();
    if (pc && pc.sched) cadMin = Math.max(1, Math.round((Date.parse(pc.sched.current_shift.end_iso) - slotMs) / 60000)); // real 7 / 9 h on a DST day
  } else {
    const fv = parseInt(String(s.frequency_value || ''), 10);
    if (s.frequency_type === 'hours') cadMin = (fv > 0 ? fv : 1) * 60;
    else cadMin = fv > 0 ? fv : (Number(cadenceMinutes) || 30);
    cadMin = Math.min(cadMin, 1440);
    const mid = new Date(nowMs); mid.setHours(0, 0, 0, 0);
    const midMs = pc ? pc.midMs : mid.getTime(); // v2.6.64: plant midnight for a plant with a zone
    const idx = Math.floor((nowMs - midMs) / (cadMin * 60000));
    slotMs = midMs + idx * cadMin * 60000;
  }
  const winMin = Math.min(Number(s.duration_window_mins) > 0 ? Number(s.duration_window_mins) : 5, cadMin);
  const slotLen = cadMin * 60000;
  const winLen = winMin * 60000;
  const windowEndMs = slotMs + winLen;
  const open = nowMs >= slotMs && nowMs < windowEndMs;
  // last CLOSED window: current slot if its window already ended, else the previous slot
  const closedStartMs = nowMs >= windowEndMs ? slotMs : slotMs - slotLen;
  return { slotMs, windowEndMs, open, cadMin, winMin, closedStartMs, closedEndMs: closedStartMs + winLen,
    slotStart: new Date(slotMs).toISOString(), windowEnd: new Date(windowEndMs).toISOString(),
    nextSlotStart: new Date(slotMs + slotLen).toISOString() };
}
// v2.4.15 / v2.6.2 (note nref61), shared by the miss sweep and summary.done_in_slot since v2.6.44 (note nref59): true when the
// SOP did not exist yet for the slot slotStartMs..windowEndMs, so that slot is never missed: (a) the SOP was created at or
// after the window end (no missed window for a slot that closed before the SOP existed); (b) a shift / handover SOP created
// in the middle of a shift has no earlier slot to miss: the shift slot that began before the SOP existed never counts, even
// when its (long) window was still open at creation. A creation time in the future (> now + 5 s) is not trusted.
function sopCreatedMsOf(sop) {
  return sop && sop.created_at ? Date.parse(String(sop.created_at).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(sop.created_at)) ? '' : 'Z')) : NaN;
}
function sopCreatedAfterSlot(sop, slotStartMs, windowEndMs, nowMs) {
  const createdMs = sopCreatedMsOf(sop);
  if (!Number.isFinite(createdMs) || createdMs > nowMs + 5000) return false;
  if (createdMs >= windowEndMs) return true;
  return isShiftSop(sop) && createdMs > slotStartMs;
}
// STUB NOTE (do not edit): the rest of the original module between here and the list function below (per-person
// helpers, the missed-window writer, the queue and ring builders) is not part of this slice. Stand-in: the missed-window
// writer runs before every read in the original; here the test data already holds every row, so it writes nothing.
function sweepClosedSopWindows(force) { return 0; }

// v2.4.49: the body of GET /api/sops/compliance as one function, so the AI chat and the action-queue counts read the
// SOP list from exactly the same source, scope and waiting rule as the nref42 page and the per-view lists.
// query = { site, line, product } (the floor user's current selection). The caller runs the sweeps first.
// v2.4.52 (G): the active SOPs of this user's own SOP views (role, plant, line, product; the body of step 2 of
// sopComplianceFor, one implementation): also the SOPs POST /api/i18n/sops may translate for him.
function visibleSopsFor(SD, user, query) {
  const { site, line, product } = query || {};
  let sopsQuery = 'SELECT * FROM standard_work_instructions WHERE active = 1';
  const sopsParams = [];
  // v2.4.25 (note nref43): a role-less SOP is shown to no floor user (the admin lists it as
  // needing a role)
  if (user.role === 'Machine Operator' || user.role === 'Maintenance Technician') {
    sopsQuery += " AND (assigned_role = ? OR assigned_role = 'All Roles')";
    sopsParams.push(user.role);
  } else if (user.role === 'Supervisor') {
    sopsQuery += " AND (assigned_role = 'Supervisor' OR assigned_role = 'All Roles')";
  }

  if (site && site !== 'All Sites') {
    sopsQuery += " AND (site = ? OR site = 'All Sites' OR site IS NULL OR site = '')";
    sopsParams.push(site);
  }
  if (line && line !== 'All Lines') {
    // v2.4.14: users are assigned short line names ("Line 1") while SOPs carry the master-data name ("Line 1 - Stamping");
    // match both ways like sopInUserScope does, otherwise the list is empty and nothing can be confirmed.
    sopsQuery += " AND (line = ? OR line LIKE ? OR ? LIKE line || ' %' OR line = 'All Lines' OR line IS NULL OR line = '')";
    sopsParams.push(line, line + ' %', line);
  }
  if (product && product !== 'All Products') {
    sopsQuery += " AND (product = ? OR product = 'All Products' OR product IS NULL OR product = '')";
    sopsParams.push(product);
  }
  sopsQuery += ' ORDER BY line, step ASC';
  // v2.6.48 (note nref44): a person-bound SOP (Kaizen phase) is in its person's list only
  return SD.prepare(sopsQuery).all(...sopsParams).filter(x => sopInUserScope(user, x) && !retiredLine(x.line) && !retiredProduct(x.product, x.line) && (!x.assigned_user || x.assigned_user === user.username));
}
// v2.6.63 (note nref45): the live shift schedule shown to a user, in the plant zone of the plant he looks at (single plant of the
// selection, else his own plant); server-zone schedule when that plant has no zone (unchanged). SOP windows keep their own clock.
function liveShiftSchedule(site, startStr, durHours, nowMs) {
  let z = null; try { z = require('../../site-time/server/msTime').zonedShiftSchedule(site, startStr, durHours, nowMs); } catch (e) { z = null; }
  return z || getShiftSchedule(startStr, durHours, new Date(nowMs));
}
function sopComplianceFor(SD, user, query, nowMs) {
  // 1. Fetch system shift settings
  const shiftStartRow = SD.prepare("SELECT value FROM system_settings WHERE key = 'shift_start_time'").get();
  const shiftDurRow = SD.prepare("SELECT value FROM system_settings WHERE key = 'shift_duration_hours'").get();
  const cadenceMinRow = SD.prepare("SELECT value FROM system_settings WHERE key = 'production_cadence_minutes'").get();

  const shiftStartTime = shiftStartRow?.value || '08:00';
  const shiftDurationHours = Number(shiftDurRow?.value) || 8;
  const cadenceMinutes = Number(cadenceMinRow?.value) || 30;

  // v2.6.64 (note nref46): the plant this view is about: ?site= only when it is inside the reader's scope (a plant outside
  // the scope is never named, not even its zone), else the single selected plant, else the user's plant. Its plant-zone shift
  // (server zone when it has none) gives the shift thresholds; each SOP's own window follows its own plant's clock (sopSlotInfo).
  const compSite = (() => {
    const want = query && query.site ? String(query.site) : null;
    const ss = SD && SD.scope && Array.isArray(SD.scope.sites) ? SD.scope.sites : null;
    let ok = false;
    if (want) { try { ok = ss ? ss.includes(want) : (['System Administrator', 'Admin'].includes(user && user.role) || inAssignment(user, { site: want, line: null }, { managers: true })); } catch (e) { ok = false; } }
    return (ok ? want : null) || (ss && ss.length === 1 ? ss[0] : null) || (user && user.site) || null;
  })();
  const shiftSchedule = liveShiftSchedule(compSite, shiftStartTime, shiftDurationHours, nowMs);

  // 2. Query active SOPs available to user role and optional scope filters
  const activeSops = visibleSopsFor(SD, user, query);

  // 3. Query compliance history logs
  let logQuery = 'SELECT * FROM sop_compliance_logs WHERE 1=1';
  const logParams = [];
  if (user.role === 'Machine Operator') {
    logQuery += " AND (operator_id = ? OR assigned_role = 'Machine Operator')";
    logParams.push(user.username);
  } else if (user.role === 'Maintenance Technician') {
    logQuery += " AND (operator_id = ? OR assigned_role = 'Maintenance Technician')";
    logParams.push(user.username);
  }
  logQuery += ' ORDER BY id DESC LIMIT 150';
  const historyLogs = SD.prepare(logQuery).all(...logParams);

  // 4. Compute adherence metrics. v2.4.25: counted over ALL in-scope rows (the 150-row history list cut the counts off);
  // operators and technicians get their OWN compliance (note nref66: own confirms and own misses, plus misses written
  // for nobody before v2.4.25), supervisors and managers the whole team in scope.
  const ownOnly = user.role === 'Machine Operator' || user.role === 'Maintenance Technician';
  const cnt = SD.prepare("SELECT SUM(status = 'COMMITTED_ON_TIME') AS c, SUM(status = 'MISSED_DEADLINE' AND "+NOROLE_SYS_MISS_EXCL+") AS m FROM sop_compliance_logs WHERE 1=1"
    + (ownOnly ? " AND (operator_id = ? OR (operator_id = 'SYSTEM' AND assigned_role = ?))" : '')).get(...(ownOnly ? [user.username, user.role] : [])) || {};
  const committedCount = Number(cnt.c) || 0;
  const missedCount = Number(cnt.m) || 0;
  const totalEvaluated = committedCount + missedCount;
  const compliancePct = totalEvaluated > 0 ? Number(((committedCount / totalEvaluated) * 100).toFixed(1)) : null;

  // Window thresholds
  const cadenceThreshold = new Date(nowMs - cadenceMinutes * 60000).toISOString();
  const shiftStartThreshold = shiftSchedule.current_shift.start_iso;

  // Map of committed SOPs per type of window
  const checkedInCadenceWindow = new Set();
  const checkedInShiftWindow = new Set();

  historyLogs.forEach(l => {
    if (l.status === 'COMMITTED_ON_TIME' && l.checked_at) {
      if (l.checked_at >= cadenceThreshold) checkedInCadenceWindow.add(l.sop_id);
      if (l.checked_at >= shiftStartThreshold) checkedInShiftWindow.add(l.sop_id);
    }
  });

  // Track any recently missed SOP ids in current session
  // v2.4.25: a miss has no checked_at: it counts by its window (closed in the current shift); floor users see their own
  // misses (and the shared ones written before v2.4.25). Read from the table, not from the 150-row history list.
  const floorMe = SOP_FLOOR_ROLES.includes(user.role);
  const recentMissedSopIds = new Set(
    SD.prepare("SELECT DISTINCT sop_id FROM sop_compliance_logs WHERE status = 'MISSED_DEADLINE' AND "+NOROLE_SYS_MISS_EXCL+" AND COALESCE(window_end, checked_at, '') > ?"
      + (floorMe ? " AND (operator_id IS NULL OR operator_id = 'SYSTEM' OR operator_id = ?)" : ''))
      .all(...[shiftStartThreshold].concat(floorMe ? [user.username] : [])).map(r => r.sop_id)
  );
  // v2.4.47 (note nref47): a once-per-shift SOP has one slot per shift, so its last window lies in the
  // PREVIOUS shift. Look back one slot for shift SOPs (not only the current shift) so the SOP reopened at the next shift
  // start shows previous_window_missed and FLICKERING_RED, as an interval SOP does after a missed slot. Interval SOPs keep
  // the current-shift rule above (no colour change for them).
  const prevShiftStartIso = new Date(new Date(shiftStartThreshold).getTime() - shiftDurationHours * 3600000).toISOString();
  const prevShiftMissedSopIds = new Set(
    SD.prepare("SELECT DISTINCT sop_id FROM sop_compliance_logs WHERE status = 'MISSED_DEADLINE' AND "+NOROLE_SYS_MISS_EXCL+" AND COALESCE(window_end, checked_at, '') > ? AND COALESCE(window_end, checked_at, '') <= ?"
      + (floorMe ? " AND (operator_id IS NULL OR operator_id = 'SYSTEM' OR operator_id = ?)" : ''))
      .all(...[prevShiftStartIso, shiftStartThreshold].concat(floorMe ? [user.username] : [])).map(r => r.sop_id)
  );

  // Check active high-priority open andons
  const openAndons = SD.prepare("SELECT * FROM andons WHERE status != 'Closed'").all(); // v2.4.45: open = not accepted
  const openAndonCount = openAndons.length;

  // 5. Evaluate and categorize every active SOP into one of 4 strict urgency tiers:
  // Tier 1: FLICKERING_RED (Overdue, missed deadline, expired SLA)
  // Tier 2: RED (Critical urgency, imminent deadline < 15% remaining)
  // Tier 3: AMBER (Approaching deadline / Active window pending)
  // Tier 4: GREEN (Committed on time in current window / shift)
  let countFlickering = 0;
  let countRed = 0;
  let countAmber = 0;
  let countGreen = 0;

  // v2.4.38 (speed plan): the open windows are computed first and their confirms (staged or final) are read in ONE query
  // instead of up to three per SOP
  const me = user && ['Machine Operator', 'Maintenance Technician', 'Supervisor'].includes(user.role) ? user.username : undefined; // v2.4.25 per person
  // v2.4.67 (note nref48): an open window that does not start inside a scheduled shift
  // (shift_count, working_days; same check and same schedule regimes as the missed-window sweep, which never counts it)
  // is hidden from the compliance view and every queue built on it. The missed counting is not touched.
  const sopPlans = shiftPlans();
  const calOpen = ms.calendarFor();
  const openSlots = activeSops.map(s => ({ s, slot: sopSlotInfo(s, nowMs, cadenceMinutes, shiftSchedule, shiftDurationHours) }))
    .filter(x => x.slot.open && (x.slot.kaizen_once || (inSiteShift(x.slot.slotMs, planAt(x.slot.windowEndMs, sopPlans), x.s.site) && !(calOpen.any && calOpen(x.slot.slotMs, x.s.site, x.s.line)))));
  // v2.6.53 (note nref49): the Kaizen task of each Kaizen SOP (project, stage, due date, overdue) for the rows and the queue
  const kzInfo = new Map();
  try {
    const kIds = [...new Set(openSlots.filter(x => x.slot.kaizen_once && x.s.kaizen_phase_id).map(x => x.s.kaizen_phase_id))];
    if (kIds.length) {
      const d = new Date(nowMs); const td = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      for (const r of db.prepare(`SELECT ph.phase_id, ph.name, ph.stage, ph.due_date, k.project_id, k.title FROM kaizen_phases ph JOIN kaizen_projects k ON k.project_id = ph.project_id WHERE ph.phase_id IN (${kIds.map(() => '?').join(',')})`).all(...kIds))
        kzInfo.set(r.phase_id, { project_id: r.project_id, project_title: r.title, task: r.name, stage: r.stage || null, due_date: r.due_date || null, overdue: !!r.due_date && r.due_date < td });
    }
  } catch (e) { /* older database without the Kaizen tables */ }
  const confirmsBy = new Map(); // sop_id -> rows of the open windows
  if (openSlots.length) {
    const minSlot = new Date(Math.min(...openSlots.map(x => x.slot.slotMs))).toISOString();
    const rows = db.prepare("SELECT sop_id, operator_id, status, checked_at, window_start FROM sop_compliance_logs WHERE status IN ('STAGED', 'COMMITTED_ON_TIME') AND (checked_at >= ? OR window_start >= ?)" + (me ? ' AND operator_id = ?' : ''))
      .all(...[minSlot, minSlot].concat(me ? [me] : []));
    for (const r of rows) { if (!confirmsBy.has(r.sop_id)) confirmsBy.set(r.sop_id, []); confirmsBy.get(r.sop_id).push(r); }
  }
  const enrichedActiveSops = openSlots.map(({ s, slot }) => {
    const isShiftFrequency = isShiftSop(s);
    // Outside its window an SOP is not actionable: it disappears until the next slot start (filtered above).
    const mine = confirmsBy.get(s.sop_id) || [];
    const isCommitted = mine.some(r => r.status === 'COMMITTED_ON_TIME' && r.checked_at && r.checked_at >= slot.slotStart && r.checked_at <= slot.windowEnd);

    let urgencyTier = 'AMBER';
    let urgencyLabel = '🟡 PENDING IN ACTIVE WINDOW';
    const isStaged = !isCommitted && mine.some(r => r.status === 'STAGED' && r.window_start === slot.slotStart);
    const myConfirm = (isCommitted || isStaged) ? mine.filter(r => r.window_start === slot.slotStart).sort((a, b) => String(b.checked_at || '').localeCompare(String(a.checked_at || '')))[0] || null : null;
    let status = isCommitted ? 'COMMITTED_ON_TIME' : (isStaged ? 'STAGED' : 'PENDING');
    let previousWindowMissed = false;

    const kz = slot.kaizen_once ? (kzInfo.get(s.kaizen_phase_id) || { project_id: s.kaizen_project_id || null, stage: null, due_date: null, overdue: false }) : null;
    if (kz) { // v2.6.53 (note nref50): one-time Kaizen task: acknowledged once = done; open = amber; overdue only as a badge
      if (isCommitted || isStaged) { urgencyTier = 'GREEN'; urgencyLabel = '🟢 KAIZEN TASK ACKNOWLEDGED'; countGreen++; }
      else { urgencyTier = 'AMBER'; urgencyLabel = kz.overdue ? `🟡 KAIZEN TASK OPEN (due ${kz.due_date}, overdue)` : `🟡 KAIZEN TASK OPEN${kz.due_date ? ` (due ${kz.due_date})` : ''}`; countAmber++; }
    } else if (isCommitted || isStaged) { // v2.4.25: a staged (own) confirm is done for this window, even after an earlier miss
      urgencyTier = 'GREEN';
      urgencyLabel = isShiftFrequency ? '🟢 SHIFT COMPLIANT (ON-TIME)' : '🟢 CADENCE COMPLIANT (ON-TIME)';
      countGreen++;
    } else {
      // Check if previously missed in recent history
      if (recentMissedSopIds.has(s.sop_id) || (isShiftFrequency && prevShiftMissedSopIds.has(s.sop_id))) {
        urgencyTier = 'FLICKERING_RED';
        // v2.4.48 (note nref51): the window open now is fresh; the label names the missed EARLIER window
        // (last shift for a once-per-shift SOP, previous slot for an interval SOP), not "overdue"
        urgencyLabel = isShiftFrequency ? '⚡ MISSED LAST SHIFT WINDOW' : '⚡ PREVIOUS WINDOW MISSED';
        // v2.4.27 (note nref52): the window that is open now is still PENDING (a new slot reopens the SOP as
        // pending); the earlier miss is flagged, the miss itself stays its own MISSED_DEADLINE history row.
        status = 'PENDING';
        previousWindowMissed = true;
        countFlickering++;
      } else {
        // v2.4.48 (note nref53): every SOP, interval or once-per-shift, is tiered on its OWN window
        // (slot start + window length; a shift SOP's slot starts at the shift start): amber while more than 15 % of the
        // window is left, red at 15 % or less, flickering red once a window was missed (above). Before, a shift SOP used
        // the shift's pct_remaining, so a 30-minute window never turned red (red came only in the last 72 min of the shift).
        // v2.4.25 (note nref54): same rule for interval SOPs.
        const wStart = Date.parse(slot.slotStart), wEnd = Date.parse(slot.windowEnd);
        const leftPct = wEnd > wStart ? ((wEnd - nowMs) / (wEnd - wStart)) * 100 : 100;
        const leftMin = Math.max(0, Math.ceil((wEnd - nowMs) / 60000));
        if (leftPct <= 15) {
          urgencyTier = 'RED';
          urgencyLabel = isShiftFrequency ? `🔴 CRITICAL: SHIFT SOP WINDOW CLOSING (${leftMin}m left)` : `🔴 CRITICAL: WINDOW CLOSING (${leftMin}m left)`;
          countRed++;
        } else {
          urgencyTier = 'AMBER';
          urgencyLabel = isShiftFrequency ? `🟡 PENDING IN SHIFT SOP WINDOW (${leftMin}m left)` : '🟡 PENDING IN ACTIVE CADENCE WINDOW';
          countAmber++;
        }
      }
    }

    return {
      ...s,
      window_open: true,
      slot_start: slot.slotStart,
      window_end: slot.windowEnd,
      next_slot_start: slot.nextSlotStart,
      window_minutes: slot.winMin,
      is_committed_current_window: isCommitted,
      previous_window_missed: previousWindowMissed,
      committed_at: myConfirm ? myConfirm.checked_at : null, // v2.4.25: time of the (own) confirm in this window
      kaizen: kz || undefined, // v2.6.53 (note nref49): one-time Kaizen task (project, stage, due date, overdue)
      ...(kz ? { critical_safety: null, standard_sec: null } : {}), // v2.6.53 (note nref56): no PPE / cycle boilerplate on a Kaizen task
      status,
      urgency_tier: urgencyTier,
      urgency_label: urgencyLabel,
      shift_window: {
        current_shift_name: shiftSchedule.current_shift.name,
        shift_time_range: `${shiftSchedule.current_shift.start_time} → ${shiftSchedule.current_shift.end_time}`,
        next_shift_name: shiftSchedule.next_shift.name,
        handover_summary: shiftSchedule.handover_summary
      }
    };
  }).filter(Boolean);

  // Sort strictly by urgency tier:
  // FLICKERING_RED (0) -> RED (1) -> AMBER (2) -> GREEN (3)
  const tierWeight = {
    'FLICKERING_RED': 0,
    'RED': 1,
    'AMBER': 2,
    'GREEN': 3
  };

  enrichedActiveSops.sort((a, b) => {
    const wa = tierWeight[a.urgency_tier] ?? 2;
    const wb = tierWeight[b.urgency_tier] ?? 2;
    if (wa !== wb) return wa - wb;
    return a.step - b.step;
  });

  const pendingCount = enrichedActiveSops.filter(s => !s.is_committed_current_window && s.status !== 'STAGED').length; // v2.4.14: confirmed (staged) is not pending

  // v2.6.44 (note nref58): done_in_slot = every assigned SOP (role + selection) is
  // confirmed by this user in its CURRENT slot, also after its window closed (the slot itself is still the current one).
  // The list above holds only open windows, so without this field the client cannot tell "all done for this slot"
  // from "missed / not confirmed and no window open now". SOPs whose current slot is not counted (outside the scheduled
  // shifts, calendar exclusion; same checks as above) are left out; with no counted SOP at all it is false.
  // v2.6.44 amendment (note nref59): a closed current slot that the miss sweep never counts because the SOP did not exist
  // yet (created at/after the window end, or a shift / handover SOP created mid-shift; sopCreatedAfterSlot) is left out
  // too: nothing was asked of the user in that slot, so it neither blocks nor gives the done text.
  let doneInSlot = false;
  if (activeSops.length && pendingCount === 0) {
    const openIds = new Set(openSlots.map(x => x.s.sop_id));
    const closedCur = activeSops.filter(s => !openIds.has(s.sop_id))
      .map(s => ({ s, slot: sopSlotInfo(s, nowMs, cadenceMinutes, shiftSchedule, shiftDurationHours) }))
      .filter(x => !x.slot.open && inSiteShift(x.slot.slotMs, planAt(x.slot.windowEndMs, sopPlans), x.s.site) && !(calOpen.any && calOpen(x.slot.slotMs, x.s.site, x.s.line))
        && !sopCreatedAfterSlot(x.s, x.slot.slotMs, x.slot.windowEndMs, nowMs));
    if (openSlots.length + closedCur.length > 0) {
      let allClosedDone = true;
      if (closedCur.length) {
        const minCur = new Date(Math.min(...closedCur.map(x => x.slot.slotMs))).toISOString();
        const cRows = db.prepare("SELECT sop_id, status, checked_at, window_start FROM sop_compliance_logs WHERE status IN ('STAGED', 'COMMITTED_ON_TIME') AND (checked_at >= ? OR window_start >= ?)" + (me ? ' AND operator_id = ?' : ''))
          .all(...[minCur, minCur].concat(me ? [me] : []));
        const bySop = new Map();
        for (const r of cRows) { if (!bySop.has(r.sop_id)) bySop.set(r.sop_id, []); bySop.get(r.sop_id).push(r); }
        allClosedDone = closedCur.every(({ s, slot }) => (bySop.get(s.sop_id) || []).some(r => r.window_start === slot.slotStart
          || (r.status === 'COMMITTED_ON_TIME' && r.checked_at && r.checked_at >= slot.slotStart && r.checked_at <= slot.windowEnd)));
      }
      doneInSlot = allClosedDone;
    }
  }

  return {
    summary: {
      compliance_pct: compliancePct,
      committed_on_time: committedCount,
      missed_count: missedCount,
      pending_count: pendingCount,
      total_active_sops: enrichedActiveSops.length,
      // v2.6.43 (note nref60): SOPs assigned to the user's role and selection, open window or not (the empty text of the
      // queue tells "no window open now" apart from "nothing assigned")
      assigned_sops: activeSops.length,
      // v2.6.44: every assigned SOP confirmed by this user in its current slot (open window or closed after the confirm)
      done_in_slot: doneInSlot,
      flickering_red_count: countFlickering,
      red_count: countRed,
      amber_count: countAmber,
      green_count: countGreen,
      open_andons_count: openAndonCount
    },
    shift_schedule: liveShiftSchedule(compSite, shiftStartTime, shiftDurationHours, nowMs), // v2.6.63 (note nref45); v2.6.64: in-scope site only
    active_sops: enrichedActiveSops,
    not_scheduled_message: (!enrichedActiveSops.length && calOpen.any && activeSops.length && activeSops.every(s => calOpen.day(nowMs, s.site, s.line))) ? 'Not scheduled today' : null,
    history_log: historyLogs
  };
}

// STUB NOTE (do not edit): other functions and routes of the original module are not part of this slice.
function register(app) {

  app.get('/api/sops/compliance', requireAuth, (req, res) => {
    const SD = scopedDb(req, res); if (!SD) return; // v2.4.19: in-scope rows only
    try { sweepClosedSopWindows(false); } catch (e) { console.error('SOP sweep failed:', e.message); }
    try { sweepTpmDue(Date.now()); } catch (e) { console.error('TPM due sweep failed:', e.message); } // v2.4.26: missing TPM signers count at once
    res.json(sopComplianceFor(SD, req.user, req.query, Date.now()));
  });
}

module.exports = { register, liveShiftSchedule, sopComplianceFor, sweepClosedSopWindows, visibleSopsFor };
