// Retired lines/products and the user scope of SOPs (shared backend platform).
// Moved verbatim from the former single server/index.js (v2.6.72, lines 6554, 6663-6693).
const db = require('../db');
function lineHitAny(a, b) { const k = v => String(v || '').split(' - ')[0].trim().toLowerCase(); return !!a && !!b && (String(a).trim().toLowerCase() === String(b).trim().toLowerCase() || k(a) === k(b)); }

// --------------------------------------------------------------------------
// SOP ON-TIME ADHERENCE & COMPLIANCE SYSTEM (With Shift Scheduling & 4-Tier Urgency)
// --------------------------------------------------------------------------
// v2.4.3: SOP visibility by the user's own assignment (plants, lines, products). Floor roles only; managers/admins see all.
// v2.4.8: a line or product that exists in master data but is no longer active is retired (soft-deleted); its SOPs are hidden.
// v2.7.1 (note nref34): did a retire period of the SOP's line or product (same name/sku and line
// matching as retiredLine / retiredProduct) overlap the window [ws, we]? ISO strings compare in time order.
function retiredInWindow(sop, ws, we) {
  try {
    const per = db.prepare('SELECT table_name, row_id FROM master_retire_periods WHERE retired_at <= ? AND (reactivated_at IS NULL OR reactivated_at >= ?)').all(we, ws);
    if (!per.length) return false;
    const ln = String(sop.line || '').trim(); const pn = String(sop.product || '').trim();
    const lineHitName = n => !!ln && !/^all\b/i.test(ln) && (n === ln || ln.startsWith(n + ' - ') || n.startsWith(ln + ' - '));
    for (const p of per) {
      if (p.table_name === 'master_lines') {
        const r = db.prepare('SELECT name FROM master_lines WHERE id = ?').get(p.row_id);
        if (r && lineHitName(String(r.name))) return true;
      } else if (p.table_name === 'master_products' && pn && !/^all\b/i.test(pn)) {
        const r = db.prepare('SELECT name, sku, line_name FROM master_products WHERE id = ?').get(p.row_id);
        if (r && (r.name === pn || r.sku === pn) && (!ln || /^all\b/i.test(ln) || lineHitName(String(r.line_name)))) return true;
      }
    }
    return false;
  } catch (e) { return false; }
}
function retiredLine(name) {
  try {
    if (!name || /^all\b/i.test(String(name))) return false;
    const r = db.prepare('SELECT SUM(active = 1) AS a, COUNT(*) AS n FROM master_lines WHERE name = ?').get(String(name).trim());
    return !!(r && r.n > 0 && !r.a);
  } catch (e) { return false; }
}
// v2.4.57 (note nref36): the product is matched by name OR sku, and per line when the line is known
// (a product retired on one line stays retired there even when another line still runs it).
function retiredProduct(name, line) {
  try {
    if (!name || /^all\b/i.test(String(name))) return false;
    const n = String(name).trim();
    let r = null;
    if (line && !/^all\b/i.test(String(line))) {
      r = db.prepare('SELECT SUM(active = 1) AS a, COUNT(*) AS n FROM master_products WHERE (name = ? OR sku = ?) AND (line_name = ? OR line_name LIKE ?)').get(n, n, String(line).trim(), String(line).trim() + ' - %');
    }
    if (!r || !r.n) r = db.prepare('SELECT SUM(active = 1) AS a, COUNT(*) AS n FROM master_products WHERE name = ? OR sku = ?').get(n, n);
    return !!(r && r.n > 0 && !r.a);
  } catch (e) { return false; }
}
function sopInUserScope(user, s) {
  if (!user || !['Machine Operator', 'Maintenance Technician', 'Supervisor'].includes(user.role)) return true;
  const wild = v => !v || /^all\b/i.test(String(v));
  const has = (list, v, loose) => {
    if (!Array.isArray(list) || !list.length || list.some(x => /^all\b/i.test(String(x)))) return true;
    return list.some(x => x === v || (loose && (String(v).startsWith(x + ' ') || String(v).split(' - ')[0] === x)));
  };
  const plants = (Array.isArray(user.plants) && user.plants.length) ? user.plants : (user.site ? [user.site] : []);
  return (wild(s.site) || has(plants, s.site)) && (wild(s.line) || has(user.lines, s.line, true)) && (wild(s.product) || has(user.products, s.product));
}

module.exports = { lineHitAny, retiredLine, retiredProduct, sopInUserScope, retiredInWindow };
