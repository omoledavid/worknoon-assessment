'use strict';

/**
 * Database layer — SQLite via Node's built-in node:sqlite (no native deps).
 * Schema: customers, orders, refund_requests.
 * Seeded with 15 mock customers and 21 orders whose dates are relative to
 * "now", so the demo cases (approved / denied / escalated) always work.
 */

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATABASE_PATH
  ? path.dirname(process.env.DATABASE_PATH)
  : path.join(__dirname, '..', 'data');
const DB_FILE = process.env.DATABASE_PATH || path.join(DATA_DIR, 'app.sqlite');

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    city TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    order_number TEXT NOT NULL UNIQUE,
    item_name TEXT NOT NULL,
    total REAL NOT NULL,
    ordered_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'delivered',
    final_sale INTEGER NOT NULL DEFAULT 0,
    condition TEXT,
    delivered_late INTEGER NOT NULL DEFAULT 0,
    item_type TEXT NOT NULL DEFAULT 'physical'
  );

  CREATE TABLE IF NOT EXISTS refund_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reference TEXT,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    order_id INTEGER NOT NULL REFERENCES orders(id),
    reason TEXT NOT NULL,
    message TEXT NOT NULL,
    decision TEXT NOT NULL,
    system_decision TEXT,
    amount REAL NOT NULL,
    customer_message TEXT NOT NULL,
    rules_applied TEXT NOT NULL DEFAULT '[]',
    audit_log TEXT NOT NULL DEFAULT '',
    injection_flagged INTEGER NOT NULL DEFAULT 0,
    ai_mode TEXT NOT NULL DEFAULT 'rule-only',
    llm_output TEXT,
    resolved_by TEXT,
    resolved_at TEXT,
    resolution_note TEXT,
    is_seed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );
`);

// Lightweight in-place migration for databases created before human review.
const refundColumns = db
  .prepare('PRAGMA table_info(refund_requests)')
  .all()
  .map((c) => c.name);
const addColumn = (name, definition) => {
  if (!refundColumns.includes(name)) {
    db.exec(`ALTER TABLE refund_requests ADD COLUMN ${name} ${definition}`);
  }
};
addColumn('system_decision', 'TEXT');
addColumn('resolved_by', 'TEXT');
addColumn('resolved_at', 'TEXT');
addColumn('resolution_note', 'TEXT');
addColumn('is_seed', 'INTEGER NOT NULL DEFAULT 0');
db.exec('UPDATE refund_requests SET system_decision = decision WHERE system_decision IS NULL');
// Existing databases created before the seeded flag was added: these are the
// two rows inserted by seed(), not user submissions.
db.exec("UPDATE refund_requests SET is_seed = 1 WHERE reference IN ('RF-0900', 'RF-0901')");

const CUSTOMERS = [
  ['Adaeze Okafor', 'adaeze.okafor@example.com', 'Lagos'],
  ['Chidi Eze', 'chidi.eze@example.com', 'Abuja'],
  ['Funke Adeyemi', 'funke.adeyemi@example.com', 'Ibadan'],
  ['Tunde Bakare', 'tunde.bakare@example.com', 'Lagos'],
  ['Ngozi Obi', 'ngozi.obi@example.com', 'Enugu'],
  ['Emeka Nwosu', 'emeka.nwosu@example.com', 'Onitsha'],
  ['Aisha Bello', 'aisha.bello@example.com', 'Kano'],
  ['Ibrahim Musa', 'ibrahim.musa@example.com', 'Kaduna'],
  ['Grace Adeleke', 'grace.adeleke@example.com', 'Osogbo'],
  ['Samuel Osei', 'samuel.osei@example.com', 'Accra'],
  ['Blessing Udo', 'blessing.udo@example.com', 'Uyo'],
  ['Yusuf Abdullahi', 'yusuf.abdullahi@example.com', 'Sokoto'],
  ['Kemi Ogunleye', 'kemi.ogunleye@example.com', 'Lagos'],
  ['David Okonkwo', 'david.okonkwo@example.com', 'Port Harcourt'],
  ['Zainab Lawal', 'zainab.lawal@example.com', 'Ilorin']
];

// [customerIndex(1-based), orderNumber, item, total, daysAgo, finalSale, condition, deliveredLate, itemType]
const ORDERS = [
  [1, 'WN-1001', 'Wireless Noise-Cancelling Headphones', 89.99, 3, 0, 'damaged — cracked ear cup', 0, 'physical'],
  [2, 'WN-1002', 'Clearance Running Sneakers', 129.99, 5, 1, null, 0, 'physical'],
  [3, 'WN-1003', 'Smart LED TV 55-inch', 899.0, 2, 0, 'dead pixels on arrival', 0, 'physical'],
  [4, 'WN-1004', 'Bluetooth Speaker', 49.99, 45, 0, null, 0, 'physical'],
  [5, 'WN-1005', 'Ceramic Dinner Set (16 pc)', 159.0, 6, 0, 'incorrect — wrong colour sent', 0, 'physical'],
  [6, 'WN-1006', 'Laptop Stand (Aluminium)', 39.99, 10, 0, null, 0, 'physical'],
  [7, 'WN-1007', 'Winter Jacket', 119.0, 20, 0, null, 0, 'physical'],
  [8, 'WN-1008', 'E-book Bundle (Digital)', 24.99, 2, 0, null, 0, 'digital'],
  [9, 'WN-1009', 'Coffee Maker', 79.99, 4, 0, 'defective — will not power on', 0, 'physical'],
  [10, 'WN-1010', 'Gift Card $50 (Digital)', 50.0, 1, 0, null, 0, 'digital'],
  [11, 'WN-1011', 'Office Chair (Ergonomic)', 249.99, 8, 0, 'damaged — torn upholstery', 0, 'physical'],
  [12, 'WN-1012', 'Smartphone 128GB', 649.0, 12, 0, 'cracked screen on arrival', 0, 'physical'],
  [13, 'WN-1013', 'Yoga Mat (Non-slip)', 29.99, 2, 0, null, 1, 'physical'],
  [14, 'WN-1014', 'Desk Lamp (LED)', 45.0, 25, 0, null, 0, 'physical'],
  [15, 'WN-1015', 'Wireless Mouse', 19.99, 1, 0, null, 0, 'physical'],
  [1, 'WN-1016', 'Phone Case (Clear)', 14.99, 40, 0, null, 0, 'physical'],
  [6, 'WN-1017', 'Mechanical Keyboard', 129.99, 7, 0, 'incorrect — wrong layout sent', 0, 'physical'],
  [5, 'WN-1018', 'Blender 1.5L', 59.99, 3, 0, 'defective — blade jammed', 0, 'physical'],
  [4, 'WN-1019', 'Running Watch (GPS)', 199.99, 60, 0, null, 0, 'physical'],
  // Samuel Osei (customer 10) — two prior refunded orders, for the
  // "multiple recent refund requests" escalation rule.
  [10, 'WN-1020', 'Fitness Tracker', 89.99, 40, 0, null, 0, 'physical'],
  [10, 'WN-1021', 'Insulated Water Bottle', 19.99, 55, 0, null, 0, 'physical']
];

function daysAgoISO(days) {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return d.toISOString();
}

function seed() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM customers').get().n;
  if (count > 0) return false;

  const insertCustomer = db.prepare('INSERT INTO customers (name, email, city) VALUES (?, ?, ?)');
  const customerIds = CUSTOMERS.map(([name, email, city]) => insertCustomer.run(name, email, city).lastInsertRowid);

  const insertOrder = db.prepare(
    'INSERT INTO orders (customer_id, order_number, item_name, total, ordered_at, final_sale, condition, delivered_late, item_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const orderIds = {};
  for (const [ci, num, item, total, days, finalSale, condition, late, type] of ORDERS) {
    const id = insertOrder.run(
      customerIds[ci - 1], num, item, total, daysAgoISO(days), finalSale, condition, late, type
    ).lastInsertRowid;
    orderIds[num] = id;
  }

  // Two prior (already resolved) refund requests for Samuel Osei, so a third
  // request from him demonstrates the multiple-requests escalation rule.
  const insertRefund = db.prepare(
    `INSERT INTO refund_requests
     (reference, customer_id, order_id, reason, message, decision, system_decision,
      amount, customer_message, rules_applied, audit_log, injection_flagged, ai_mode, created_at, is_seed)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'rule-only', ?, 1)`
  );
  const prior = [
    ['WN-1020', 'damaged', 'The tracker arrived with a scratched screen.', 'Approved',
     'Your refund of $89.99 for the Fitness Tracker was approved.'],
    ['WN-1021', 'incorrect', 'I received the wrong colour bottle.', 'Approved',
     'Your refund of $19.99 for the Insulated Water Bottle was approved.']
  ];
  prior.forEach(([orderNum, reason, message, decision, customerMessage], i) => {
    insertRefund.run(
      `RF-${String(900 + i).padStart(4, '0')}`,
      customerIds[9],
      orderIds[orderNum],
      reason, message, decision, decision,
      orderNum === 'WN-1020' ? 89.99 : 19.99,
      customerMessage,
      JSON.stringify(['Damaged/incorrect item reported within 30 days; amount under $500.']),
      'Seeded historical request (resolved before this demo).',
      daysAgoISO(orderNum === 'WN-1020' ? 38 : 52)
    );
  });

  return true;
}

module.exports = { db, seed, DB_FILE };
