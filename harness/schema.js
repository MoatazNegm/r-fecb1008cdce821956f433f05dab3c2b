'use strict';
// STUB (do not edit). The tables this slice reads, reduced to the columns it uses (same names and types as the
// original). No password or key column exists anywhere. Contract: contracts/database.md
module.exports = `
CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, name TEXT, role TEXT NOT NULL,
  site TEXT, plants TEXT, lines TEXT, products TEXT, active INTEGER DEFAULT 1);
CREATE TABLE master_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, site_name TEXT, name TEXT NOT NULL, active INTEGER DEFAULT 1);
CREATE TABLE master_products (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, sku TEXT, line_name TEXT, active INTEGER DEFAULT 1);
CREATE TABLE master_retire_periods (id INTEGER PRIMARY KEY AUTOINCREMENT, table_name TEXT, row_id INTEGER, retired_at TEXT, reactivated_at TEXT);
CREATE TABLE system_settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE andons (id INTEGER PRIMARY KEY AUTOINCREMENT, andon_id TEXT, line TEXT, site TEXT, status TEXT);
CREATE TABLE standard_work_instructions (id INTEGER PRIMARY KEY AUTOINCREMENT, sop_id TEXT UNIQUE NOT NULL,
  site TEXT DEFAULT 'All Sites', line TEXT NOT NULL, product TEXT DEFAULT 'All Products', step INTEGER NOT NULL, title TEXT NOT NULL,
  description TEXT, process_type TEXT DEFAULT 'standard_work', frequency_type TEXT DEFAULT 'interval_minutes', frequency_value INTEGER DEFAULT 30,
  duration_window_mins INTEGER DEFAULT 5, assigned_role TEXT DEFAULT 'Machine Operator', assigned_user TEXT, kaizen_phase_id TEXT,
  kaizen_project_id TEXT, standard_sec REAL NOT NULL, critical_safety TEXT NOT NULL, active INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE sop_compliance_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, log_id TEXT UNIQUE NOT NULL, sop_id TEXT NOT NULL,
  site TEXT DEFAULT 'Plant A', line TEXT NOT NULL, product TEXT DEFAULT 'All Products', process_type TEXT NOT NULL, title TEXT NOT NULL,
  description TEXT, assigned_role TEXT NOT NULL, operator_id TEXT NOT NULL, frequency_type TEXT DEFAULT 'interval_minutes',
  frequency_value INTEGER DEFAULT 30, window_start TEXT, window_end TEXT, status TEXT NOT NULL, checked_at TEXT, notes TEXT,
  ack_comment TEXT, created_at DATETIME DEFAULT '2000-01-01 00:00:00');
`;
