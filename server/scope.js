// v2.4.19: scope filtering everywhere (user order 2026-10-25 ~21:40).
// Operators, technicians and supervisors see ONLY their current selection of plant, line and product, and only inside
// their assignment; managers (Plant Manager, CI Lead) and admins may select several plants/lines/products or everything.
// Enforced on the server: every read of a scoped table goes through a scoped reader that replaces the table by its
// in-scope rows, so lists, figures, charts, history, reports and the AI context are all computed from in-scope rows.
// Read-only helper over the normal data access (db.prepare); no storage code.
const db = require('./db');

const FLOOR = ['Machine Operator', 'Maintenance Technician', 'Supervisor'];
const isAll = v => v === undefined || v === null || /^all\b/i.test(String(v).trim()) || String(v).trim() === '';
const lineKey = v => String(v || '').split(' - ')[0].trim().toLowerCase();
// "Line 1" = "Line 1 - Stamping" (both ways), never "Line 10"
function lineHit(a, b) {
  if (!a || !b) return false;
  const A = String(a).trim().toLowerCase(), B = String(b).trim().toLowerCase();
  return A === B || lineKey(a) === lineKey(b);
}
function textHasLine(text, line) {
  if (!text || !line) return false;
  const k = lineKey(line).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(^|[^a-z0-9])' + k + '(?![0-9])', 'i').test(String(text));
}
function list(v) {
  if (v === undefined || v === null || v === '') return null;
  const arr = (Array.isArray(v) ? v : String(v).split(',')).map(x => String(x).trim()).filter(Boolean);
  if (!arr.length || arr.some(isAll)) return null;
  return Array.from(new Set(arr));
}
function parseJsonList(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') { try { const j = JSON.parse(v); return Array.isArray(j) ? j : [v]; } catch (e) { return [v]; } }
  return [];
}
function masterLines() {
  try { return db.prepare('SELECT DISTINCT site_name, name FROM master_lines WHERE active = 1').all(); } catch (e) { return []; }
}
function masterProducts() {
  try { return db.prepare('SELECT DISTINCT line_name, name FROM master_products WHERE active = 1').all(); } catch (e) { return []; }
}

// The user's assignment: null = everything.
// v2.6.50 (note nref65): with opts.managers the
// Plant Manager and the CI Lead are limited to their assigned plants and lines too (5S checks, places, Kaizen plans and
// ideas). Admin and System Administrator stay unrestricted. Without the option (all older callers) nothing changes.
const MANAGERS = ['Plant Manager', 'Continuous Improvement Lead'];
function assignmentOf(user, opts) {
  const limited = user && (FLOOR.includes(user.role) || (opts && opts.managers && MANAGERS.includes(user.role)));
  if (!limited) return { sites: null, lines: null, products: null, floor: false };
  const plants = parseJsonList(user.plants).filter(Boolean);
  const sites = (plants.length ? plants : (user.site ? [user.site] : [])).filter(x => !isAll(x));
  const lines = parseJsonList(user.lines).filter(Boolean);
  const products = parseJsonList(user.products).filter(Boolean);
  return {
    floor: true,
    sites: sites.length && !plants.some(isAll) ? sites : null,
    lines: lines.length && !lines.some(isAll) ? lines : null,
    products: products.length && !products.some(isAll) ? products : null
  };
}

// Selection from the request (query or body.scope): site/line/product or sites/lines/products (comma lists).
function selectionOf(req) {
  const q = Object.assign({}, req.query || {}, (req.body && typeof req.body.scope === 'object' && req.body.scope) || {});
  return {
    sites: list(q.sites !== undefined ? q.sites : q.site),
    lines: list(q.lines !== undefined ? q.lines : q.line),
    products: list(q.products !== undefined ? q.products : q.product)
  };
}

// Effective scope = selection inside the assignment. Returns { error } when a floor user selects outside it.
function scopeOf(req) {
  const user = req.user;
  const A = assignmentOf(user);
  const S = selectionOf(req);
  if (A.floor) {
    const bad = [];
    const mlines = masterLines();
    if (S.sites && A.sites) S.sites.forEach(s => { if (!A.sites.includes(s)) bad.push(s); });
    if (S.lines) S.lines.forEach(l => {
      if (A.lines) { if (!A.lines.some(a => lineHit(a, l))) bad.push(l); }
      else if (A.sites) { const ok = mlines.some(m => A.sites.includes(m.site_name) && lineHit(m.name, l)); if (!ok && mlines.some(m => lineHit(m.name, l))) bad.push(l); }
    });
    if (S.products && A.products) S.products.forEach(p => { if (!A.products.includes(p)) bad.push(p); });
    if (bad.length) return { error: 'Forbidden: outside your assignment: ' + bad.join(', '), outside: bad };
  }
  const sc = {
    floor: A.floor,
    role: user && user.role,
    sites: S.sites || A.sites,
    lines: S.lines || A.lines,
    products: S.products || A.products
  };
  // lines of the chosen sites, for tables without a site column
  if (sc.sites && !sc.lines) {
    const ml = masterLines().filter(m => sc.sites.includes(m.site_name)).map(m => m.name);
    sc.siteLines = ml;
  } else if (sc.sites && sc.lines) {
    // keep only the selected lines that belong to the selected sites (when the line is known in master data)
    const ml = masterLines();
    sc.lines = sc.lines.filter(l => { const m = ml.filter(x => lineHit(x.name, l)); return !m.length || m.some(x => sc.sites.includes(x.site_name)); });
    if (!sc.lines.length) sc.lines = ['__none__'];
  }
  sc.all = !sc.sites && !sc.lines && !sc.products;
  return sc;
}

const lit = v => "'" + String(v).replace(/'/g, "''") + "'";
const TABLES = {
  production_logs: { line: 'line', product: 'product', site: 'site' },
  downtime_events: { line: 'line', site: 'site', product: 'product' }, // v2.4.20: product of the downtime (null = any, older rows)
  andons: { line: 'line', site: 'site' },
  events: { line: 'line', site: 'site', product: 'product_sku' },
  quality_defects: { line: 'line', product: 'product', site: 'site' },
  changeover_studies: { lineText: 'line_machine', productAny: ['from_product', 'to_product'] },
  tpm_orders: { lineText: 'line_machine', site: 'site' }, // v2.4.26: plant of the order (NULL = older order, any plant)
  kaizen_and_5s: { lineText: 'area_zone' },
  work_studies: { lineText: 'workstation', product: 'job_product', lineOrProduct: true },
  standard_work_instructions: { line: 'line', product: 'product', site: 'site', wild: true },
  sop_compliance_logs: { line: 'line', product: 'product', site: 'site', wild: true },
  concerns: { line: 'line', product: 'product', site: 'site' } // v2.6.63 (note nref64): concerns read through the scoped reader (report 8, chat)
};

function distinct(table, col) {
  try { return db.prepare(`SELECT DISTINCT ${col} AS v FROM ${table} WHERE ${col} IS NOT NULL AND ${col} != ''`).all().map(r => r.v); } catch (e) { return []; }
}
const wildOr = (col, on) => (on ? ` OR ${col} IS NULL OR ${col} = '' OR ${col} LIKE 'All%'` : '');

// SQL condition (literal values) selecting the in-scope rows of a table; '' = no filter.
function whereFor(sc, table) {
  const t = TABLES[table];
  if (!t || sc.all) return '';
  const parts = [];
  const lines = sc.lines || sc.siteLines || null;
  let lineCond = null, prodCond = null;
  if (lines) {
    if (t.line) {
      const vals = distinct(table, t.line).filter(v => lines.some(l => lineHit(v, l)) || (t.wild && isAll(v)));
      lineCond = '(' + (vals.length ? `${t.line} IN (${vals.map(lit).join(',')})` : '0') + wildOr(t.line, t.wild) + ')';
    } else if (t.lineText) {
      const vals = distinct(table, t.lineText).filter(v => lines.some(l => textHasLine(v, l)));
      lineCond = vals.length ? `${t.lineText} IN (${vals.map(lit).join(',')})` : '0';
    }
  }
  if (sc.products) {
    if (t.product) prodCond = `(${t.product} IN (${sc.products.map(lit).join(',')})` + (t.lineOrProduct ? '' : ` OR ${t.product} IS NULL OR ${t.product} = '' OR ${t.product} LIKE 'All%'`) + ')';
    else if (t.productAny) prodCond = '(' + t.productAny.map(c => `${c} IN (${sc.products.map(lit).join(',')})`).join(' OR ') + ` OR (${t.productAny.map(c => `COALESCE(${c}, '') = ''`).join(' AND ')}))`;
  }
  if (t.lineOrProduct && lineCond && prodCond) parts.push(`(${lineCond} OR ${prodCond})`);
  else { if (lineCond) parts.push(lineCond); if (prodCond) parts.push(prodCond); }
  if (sc.sites && t.site) parts.push(`(${t.site} IN (${sc.sites.map(lit).join(',')}) OR ${t.site} IS NULL OR ${t.site} = ''${t.wild ? ` OR ${t.site} LIKE 'All%'` : ''})`);
  return parts.join(' AND ');
}

const KW = new Set(['WHERE', 'GROUP', 'ORDER', 'LIMIT', 'JOIN', 'LEFT', 'INNER', 'ON', 'UNION', 'HAVING', 'AS', 'CROSS', 'OUTER', 'NATURAL']);
// A reader whose prepare() replaces every scoped table in FROM/JOIN by its in-scope rows.
function scopedReader(sc) {
  const cache = {};
  const w = t => (cache[t] !== undefined ? cache[t] : (cache[t] = whereFor(sc, t)));
  const re = new RegExp('\\b(FROM|JOIN)\\s+(' + Object.keys(TABLES).join('|') + ')\\b(\\s+(?:AS\\s+)?([A-Za-z_][A-Za-z0-9_]*))?', 'gi');
  const rewrite = sql => {
    if (!/^\s*(SELECT|WITH)\b/i.test(sql)) return sql;
    return sql.replace(re, (m, kw, table, aliasPart, alias) => {
      const cond = w(table.toLowerCase());
      if (!cond) return m;
      const hasAlias = alias && !KW.has(alias.toUpperCase());
      const name = hasAlias ? alias : table;
      return `${kw} (SELECT * FROM ${table} WHERE ${cond}) AS ${name}` + (aliasPart && !hasAlias ? aliasPart : '');
    });
  };
  return { prepare: sql => db.prepare(rewrite(sql)), rewrite, scope: sc };
}

// Express helper: returns the scoped reader, or sends 403 for a selection outside the assignment.
function scopedDb(req, res) {
  const sc = scopeOf(req);
  if (sc.error) { res.status(403).json({ error: sc.error, outside: sc.outside }); return null; }
  return scopedReader(sc);
}

// Is a (site, line, product) inside the user's assignment? (writes)
function inAssignment(user, row, opts) {
  const A = assignmentOf(user, opts);
  if (!A.floor) return true;
  if (A.sites && row.site && !isAll(row.site) && !A.sites.includes(row.site)) return false;
  if (A.lines && row.line && !isAll(row.line) && !A.lines.some(a => lineHit(a, row.line))) return false;
  if (A.products && row.product && !isAll(row.product) && !A.products.includes(row.product)) return false;
  return true;
}

// REDUCED COPY (do not edit): the rest of this shared file (text-mention helpers) is not part of this slice.
module.exports = { FLOOR, MANAGERS, isAll, lineHit, textHasLine, assignmentOf, selectionOf, scopeOf, whereFor, scopedReader, scopedDb, inAssignment };
