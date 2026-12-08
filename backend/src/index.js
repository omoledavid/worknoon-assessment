'use strict';

/**
 * Worknoon Refunds — backend API (Express + SQLite).
 *
 * Endpoints:
 *   GET  /api/health
 *   GET  /api/policy                    refund policy document (JSON)
 *   GET  /api/customers                 15 mock customers
 *   GET  /api/customers/:id/orders      order history for a customer
 *   POST /api/refund-requests           submit a refund request
 *   GET  /api/refund-requests           list requests (optional ?decision=)
 *   GET  /api/refund-requests/:id       one request with full audit trail
 *
 * Decision flow for POST /api/refund-requests:
 *   1. Injection guard scans the free-text message.
 *   2. Deterministic policy engine decides (src/policy.js).
 *   3. If a LLM key is configured AND no injection was flagged, the LLM
 *      classifies the same facts; its output is validated against the
 *      engine. A conflict, or any LLM error, forces Escalated with an
 *      audit note. The engine's decision is never overridden by the LLM.
 *   4. The request, decision, reasoning and audit trail are stored and
 *      returned. The customer-facing message never exposes internals.
 */

const express = require('express');
const { db, seed } = require('./db');
const { evaluate, REASON_LABELS, POLICY_SUMMARY } = require('./policy');
const { scan } = require('./injection');
const llm = require('./llm');

const PORT = Number(process.env.PORT || 8000);
const app = express();

app.use(express.json({ limit: '64kb' }));

// CORS — the demo frontend runs on another origin (port 4173). For a
// production deployment this should be restricted to the frontend origin.
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', process.env.CORS_ORIGIN || '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Accept');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

seed();

function rowToCustomer(r) {
  return { id: r.id, name: r.name, email: r.email, city: r.city };
}

function normalizeTimestamp(value) {
  if (!value) return value;
  if (/Z$|[+-]\d\d:\d\d$/.test(value)) return value;
  return `${value.replace(' ', 'T')}Z`;
}

function money(n) {
  return `$${Number(n).toFixed(2)}`;
}

function rowToOrder(r) {
  return {
    id: r.id,
    customer_id: r.customer_id,
    order_number: r.order_number,
    item_name: r.item_name,
    total: r.total,
    ordered_at: r.ordered_at,
    status: r.status,
    final_sale: Boolean(r.final_sale),
    condition: r.condition,
    delivered_late: Boolean(r.delivered_late),
    item_type: r.item_type
  };
}

function rowToRefund(r) {
  const customer = db.prepare('SELECT name FROM customers WHERE id = ?').get(r.customer_id);
  const order = db.prepare('SELECT order_number, item_name FROM orders WHERE id = ?').get(r.order_id);
  return {
    id: r.id,
    reference: r.reference,
    customer_id: r.customer_id,
    customer_name: customer ? customer.name : null,
    order_id: r.order_id,
    order_number: order ? order.order_number : null,
    item_name: order ? order.item_name : null,
    reason: r.reason,
    reason_label: REASON_LABELS[r.reason] || r.reason,
    message: r.message,
    decision: r.decision,
    system_decision: r.system_decision || r.decision,
    amount: r.amount,
    customer_message: r.customer_message,
    rules_applied: JSON.parse(r.rules_applied || '[]'),
    audit_log: r.audit_log,
    injection_flagged: Boolean(r.injection_flagged),
    ai_mode: r.ai_mode,
    llm_output: r.llm_output ? JSON.parse(r.llm_output) : null,
    resolved_by: r.resolved_by || null,
    resolved_at: normalizeTimestamp(r.resolved_at),
    resolution_note: r.resolution_note || null,
    seeded: Boolean(r.is_seed),
    created_at: normalizeTimestamp(r.created_at)
  };
}

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    llm_configured: llm.isConfigured(),
    ai_mode: llm.isConfigured() ? 'llm' : 'rule-only',
    time: new Date().toISOString()
  });
});

app.get('/api/policy', (req, res) => {
  res.json({
    title: 'Worknoon Refund Policy',
    version: '1.0',
    rules: POLICY_SUMMARY,
    thresholds: { refund_window_days: 30, changed_mind_days: 14, human_review_above_usd: 500 },
    note: 'Rules are applied in order by a deterministic engine. The AI layer explains and classifies; it cannot change a decision.'
  });
});

app.get('/api/customers', (req, res) => {
  const rows = db.prepare('SELECT id, name, email, city FROM customers ORDER BY name').all();
  res.json(rows.map(rowToCustomer));
});

app.get('/api/customers/:id/orders', (req, res) => {
  const customerId = Number(req.params.id);
  if (!Number.isInteger(customerId)) return res.status(400).json({ message: 'Invalid customer id.' });
  const customer = db.prepare('SELECT id FROM customers WHERE id = ?').get(customerId);
  if (!customer) return res.status(404).json({ message: 'Customer not found.' });
  const rows = db.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY ordered_at DESC').all(customerId);
  res.json(rows.map(rowToOrder));
});

app.post('/api/refund-requests', async (req, res) => {
  const { customer_id, order_id, reason, message } = req.body || {};

  if (!Number.isInteger(customer_id) || !Number.isInteger(order_id)) {
    return res.status(400).json({ message: 'customer_id and order_id are required.' });
  }
  if (!Object.hasOwn(REASON_LABELS, reason)) {
    return res.status(400).json({ message: `reason must be one of: ${Object.keys(REASON_LABELS).join(', ')}.` });
  }
  if (!message || typeof message !== 'string' || message.trim().length < 3) {
    return res.status(400).json({ message: 'message is required (at least 3 characters).' });
  }
  if (message.trim().length > 500) {
    return res.status(400).json({ message: 'message must be 500 characters or fewer.' });
  }

  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customer_id);
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(order_id);
  if (!customer) return res.status(404).json({ message: 'Customer not found.' });
  if (!order) return res.status(404).json({ message: 'Order not found.' });
  if (order.customer_id !== customer.id) {
    return res.status(400).json({ message: 'That order does not belong to this customer.' });
  }

  const priorRequestCount = db
    .prepare(
      `SELECT COUNT(*) AS n FROM refund_requests
       WHERE customer_id = ? AND created_at >= datetime('now', '-90 days')`
    )
    .get(customer.id).n;

  // 1. Injection guard — customer text is untrusted data.
  const injection = scan(message.trim());

  // 2. Deterministic engine decides.
  let result = evaluate({
    order,
    customer,
    reason,
    message: message.trim(),
    priorRequestCount,
    injection
  });
  let aiMode = llm.isConfigured() ? 'llm' : 'rule-only';
  let llmOutput = null;

  // 3. LLM classification (only when configured and no injection flagged).
  //    Its output is validated against the engine; conflicts escalate.
  if (llm.isConfigured() && !injection.flagged) {
    const ageDays = Math.floor((Date.now() - new Date(order.ordered_at).getTime()) / (24 * 60 * 60 * 1000));
    const llmResult = await llm.classify({
      customerName: customer.name,
      orderNumber: order.order_number,
      itemName: order.item_name,
      amount: Number(order.total),
      orderAgeDays: ageDays,
      finalSale: Boolean(order.final_sale),
      itemType: order.item_type,
      deliveredLate: Boolean(order.delivered_late),
      priorRequestCount,
      reason,
      message: message.trim()
    });

    if (llmResult.error) {
      result.audit.push(`LLM CHECK: ${llmResult.error}. Policy engine decision stands; request escalated so a human can confirm.`);
      result.rulesApplied.push('AI check unavailable — escalated for human confirmation.');
      result.decision = 'Escalated';
      result.customerMessage =
        'Thanks for your message. Our automated check hit a snag, so a member of our support team will review your request personally and get back to you.';
      llmOutput = { error: llmResult.error };
    } else {
      llmOutput = { classification: llmResult.classification, reasoning: llmResult.reasoning };
      result.audit.push(`LLM CHECK: classified as ${llmResult.classification}. Reasoning: "${llmResult.reasoning}"`);
      if (llmResult.classification !== result.decision) {
        result.audit.push(
          `LLM CONFLICT: the LLM classified this as ${llmResult.classification}, but the policy engine decided ${result.decision}. The policy engine wins; the request is escalated for human review.`
        );
        result.rulesApplied.push('AI classification conflicted with the policy engine — escalated for human review.');
        result.decision = 'Escalated';
        result.customerMessage =
          'Thanks for your message. Our system flagged this request for a second look, so a member of our support team will review it personally and get back to you.';
      } else {
        result.audit.push('LLM CHECK: agreed with the policy engine.');
      }
    }
  } else if (!llm.isConfigured()) {
    result.audit.push('AI MODE: rule-only — no LLM API key configured, so no LLM call was made. The policy engine decided and explained.');
  } else {
    aiMode = 'llm-skipped';
    result.audit.push('AI MODE: LLM skipped — injection attempt detected, so the message was not sent to the model.');
  }

  const insert = db.prepare(
    `INSERT INTO refund_requests
     (customer_id, order_id, reason, message, decision, system_decision, amount, customer_message,
      rules_applied, audit_log, injection_flagged, ai_mode, llm_output)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const info = insert.run(
    customer.id,
    order.id,
    reason,
    message.trim(),
    result.decision,
    result.decision,
    Number(order.total),
    result.customerMessage,
    JSON.stringify(result.rulesApplied),
    result.audit.join('\n'),
    injection.flagged ? 1 : 0,
    aiMode,
    llmOutput ? JSON.stringify(llmOutput) : null
  );
  const reference = `RF-${String(info.lastInsertRowid).padStart(4, '0')}`;
  db.prepare('UPDATE refund_requests SET reference = ? WHERE id = ?').run(reference, info.lastInsertRowid);

  const saved = db.prepare('SELECT * FROM refund_requests WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(rowToRefund(saved));
});

// Human review: only an escalated, unresolved request can be resolved.
// The system decision is preserved; the final decision, reviewer and note are
// recorded and appended to the immutable audit trail.
app.patch('/api/refund-requests/:id/resolution', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ message: 'Invalid request id.' });
  }

  const { decision, reviewer, note } = req.body || {};
  if (!['Approved', 'Denied'].includes(decision)) {
    return res.status(400).json({ message: 'decision must be Approved or Denied.' });
  }
  if (typeof reviewer !== 'string' || reviewer.trim().length < 2 || reviewer.trim().length > 80) {
    return res.status(400).json({ message: 'reviewer is required (2-80 characters).' });
  }
  if (typeof note !== 'string' || note.trim().length < 3 || note.trim().length > 500) {
    return res.status(400).json({ message: 'note is required (3-500 characters).' });
  }

  const row = db.prepare('SELECT * FROM refund_requests WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ message: 'Refund request not found.' });
  if (row.decision !== 'Escalated') {
    return res.status(409).json({ message: 'Only escalated requests can be resolved by a human.' });
  }
  if (row.resolved_at) {
    return res.status(409).json({ message: 'This request has already been resolved.' });
  }

  const resolvedAt = new Date().toISOString();
  const reviewerName = reviewer.trim();
  const reviewNote = note.trim();
  const customerMessage =
    decision === 'Approved'
      ? `After human review, your refund of ${money(row.amount)} has been approved. The money will be returned to your original payment method within 3-5 working days.`
      : 'After human review, we are unable to approve this refund. A member of our support team will follow up with you if you have questions.';
  const auditEntry = `HUMAN REVIEW (${resolvedAt}) by ${reviewerName}: system decision Escalated -> ${decision}. Note: ${reviewNote}`;

  const info = db
    .prepare(
      `UPDATE refund_requests
       SET decision = ?, customer_message = ?, audit_log = audit_log || ?,
           resolved_by = ?, resolved_at = ?, resolution_note = ?
       WHERE id = ? AND decision = 'Escalated' AND resolved_at IS NULL`
    )
    .run(decision, customerMessage, `\n${auditEntry}`, reviewerName, resolvedAt, reviewNote, id);

  if (info.changes === 0) {
    return res.status(409).json({ message: 'This request has already been resolved.' });
  }

  const updated = db.prepare('SELECT * FROM refund_requests WHERE id = ?').get(id);
  res.json(rowToRefund(updated));
});

app.get('/api/refund-requests', (req, res) => {
  const { decision } = req.query;
  let rows;
  if (decision && ['Approved', 'Denied', 'Escalated'].includes(decision)) {
    rows = db.prepare('SELECT * FROM refund_requests WHERE decision = ? ORDER BY created_at DESC, id DESC').all(decision);
  } else {
    rows = db.prepare('SELECT * FROM refund_requests ORDER BY created_at DESC, id DESC').all();
  }
  res.json(rows.map(rowToRefund));
});

// Clear only requests submitted by the user. Seeded demo/history rows are kept.
app.delete('/api/refund-requests', (req, res) => {
  if (req.query.scope !== 'user') {
    return res.status(400).json({ message: 'scope=user is required.' });
  }
  const info = db.prepare('DELETE FROM refund_requests WHERE is_seed = 0').run();
  const kept = db.prepare('SELECT COUNT(*) AS n FROM refund_requests WHERE is_seed = 1').get().n;
  res.json({ deleted: info.changes, kept });
});

app.get('/api/refund-requests/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM refund_requests WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ message: 'Refund request not found.' });
  res.json(rowToRefund(row));
});

app.use((req, res) => res.status(404).json({ message: 'Not found.' }));

// Keep API errors JSON-shaped (malformed JSON bodies, unexpected failures).
app.use((err, req, res, next) => {
  console.error(err);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    message: status === 400 ? 'Invalid JSON request body.' : 'Internal server error.'
  });
});

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Worknoon Refunds API listening on http://0.0.0.0:${PORT}`);
    console.log(`AI mode: ${llm.isConfigured() ? `llm (${llm.config().model} @ ${llm.config().baseUrl})` : 'rule-only (no LLM_API_KEY set)'}`);
  });
}

module.exports = app;
