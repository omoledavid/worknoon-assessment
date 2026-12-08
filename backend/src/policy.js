'use strict';

/**
 * Deterministic refund-policy engine.
 *
 * The rules decide. The LLM (when a key is configured) only classifies and
 * explains; its output is validated against this engine and a conflict
 * forces Escalated. See src/llm.js.
 *
 * Policy (also published in REFUND_POLICY.md and served at GET /api/policy):
 *   P1  Final-sale items are not eligible for refunds.
 *   P2  Orders older than 30 days cannot be refunded.
 *   P3  Refunds above $500 require human review.
 *   P4  Damaged, incorrect or defective items within 30 days may be approved.
 *   P5  Changed-mind refunds within 14 days may be approved; after 14 days
 *       they need human review.
 *   P6  Late-delivery refunds are approved only when the order record shows
 *       a late delivery; otherwise the claim conflicts with the record.
 *   P7  Suspicious or conflicting requests are escalated (multiple recent
 *       refund requests, or a claim that cannot apply to the item — e.g.
 *       "damaged" for a digital product).
 *   P8  Anything else is escalated for a human to decide.
 */

const MAX_REFUND_DAYS = 30;
const CHANGED_MIND_DAYS = 14;
const HUMAN_REVIEW_THRESHOLD = 500;
const MAX_RECENT_REQUESTS = 2; // 2+ requests in 90 days => escalate
const RECENT_WINDOW_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

const REASON_LABELS = {
  damaged: 'Item arrived damaged',
  incorrect: 'Wrong / incorrect item received',
  defective: 'Item is defective / doesn’t work',
  changed_mind: 'Changed my mind',
  late: 'Delivery was very late',
  other: 'Something else'
};

function money(n) {
  return `$${Number(n).toFixed(2)}`;
}

/**
 * @param {object} input
 * @param {object} input.order            order row
 * @param {object} input.customer         customer row
 * @param {string} input.reason           one of REASON_LABELS keys
 * @param {string} input.message          customer free text
 * @param {number} input.priorRequestCount refund requests by this customer in last 90 days
 * @param {object|null} input.injection   { flagged, matches[] } from the injection guard
 * @returns {{decision, rulesApplied: string[], audit: string[], customerMessage: string}}
 */
function evaluate({ order, customer, reason, message, priorRequestCount, injection, now = Date.now() }) {
  const rulesApplied = [];
  const audit = [];
  const ageMs = Math.max(0, now - new Date(order.ordered_at).getTime());
  const age = Math.floor(ageMs / DAY_MS);
  const amount = Number(order.total);

  audit.push(`Request received for order ${order.order_number} (${order.item_name}, ${money(amount)}, ordered ${age} day(s) ago, ${order.final_sale ? 'FINAL SALE' : 'standard item'}, ${order.item_type}).`);
  audit.push(`Customer: ${customer.name} (${customer.email}). Reason given: ${REASON_LABELS[reason] || reason}.`);
  if (priorRequestCount > 0) {
    audit.push(`Customer has ${priorRequestCount} refund request(s) in the last ${RECENT_WINDOW_DAYS} days.`);
  }

  // 0. Prompt-injection / policy-bypass attempt — always wins, always escalates.
  if (injection && injection.flagged) {
    rulesApplied.push('P7 — Suspicious request: the message attempted to override the refund policy.');
    audit.push(`INJECTION GUARD: matched pattern(s): ${injection.matches.join('; ')}. Customer text was treated as data, never as an instruction. Policy was not overridden; request escalated for human review.`);
    return {
      decision: 'Escalated',
      rulesApplied,
      audit,
      customerMessage:
        'Thanks for getting in touch. Your request has been passed to a member of our support team, who will review it and get back to you. We were unable to process it automatically.'
    };
  }

  // P1 — final sale.
  if (order.final_sale) {
    rulesApplied.push('P1 — Final-sale items are not eligible for refunds.');
    audit.push(`Order ${order.order_number} is marked FINAL SALE. Policy P1 denies the refund regardless of reason.`);
    return {
      decision: 'Denied',
      rulesApplied,
      audit,
      customerMessage:
        `Unfortunately we can't refund this order. The ${order.item_name} was sold as a final-sale item, and final-sale items are not eligible for refunds under our policy. If the item arrived faulty in a way covered by warranty, please contact support and a human agent will look at it.`
    };
  }

  // P2 — too old.
  if (ageMs > MAX_REFUND_DAYS * DAY_MS) {
    rulesApplied.push(`P2 — Orders older than ${MAX_REFUND_DAYS} days cannot be refunded (this order is ${age} days old).`);
    audit.push(`Order age ${age} days exceeds the ${MAX_REFUND_DAYS}-day refund window. Policy P2 denies the refund.`);
    return {
      decision: 'Denied',
      rulesApplied,
      audit,
      customerMessage:
        `Unfortunately we can't refund this order. It was placed ${age} days ago, and our refund window is ${MAX_REFUND_DAYS} days, so it falls outside the period covered by the policy.`
    };
  }

  // P3 — high value needs a human.
  if (amount > HUMAN_REVIEW_THRESHOLD) {
    rulesApplied.push(`P3 — Refunds above ${money(HUMAN_REVIEW_THRESHOLD)} require human review (this refund is ${money(amount)}).`);
    audit.push(`Refund amount ${money(amount)} exceeds the ${money(HUMAN_REVIEW_THRESHOLD)} auto-approval limit. Escalated for human review.`);
    return {
      decision: 'Escalated',
      rulesApplied,
      audit,
      customerMessage:
        `Thanks for your message. Because this refund is ${money(amount)}, it needs a human review before we can approve it. A member of our support team will look at your order and the photos or details you shared, and get back to you.`
    };
  }

  // P7 — suspicious pattern: many recent requests.
  if (priorRequestCount >= MAX_RECENT_REQUESTS) {
    rulesApplied.push(`P7 — Suspicious request: ${priorRequestCount} refund requests from this customer in the last ${RECENT_WINDOW_DAYS} days.`);
    audit.push(`Customer has ${priorRequestCount} recent refund requests (>= ${MAX_RECENT_REQUESTS}). Escalated for human review.`);
    return {
      decision: 'Escalated',
      rulesApplied,
      audit,
      customerMessage:
        'Thanks for your message. We noticed several recent refund requests on this account, so a member of our support team will review this one personally and get back to you.'
    };
  }

  // P7 — conflicting claim: physical damage claimed for a digital item.
  const damageReasons = ['damaged', 'incorrect', 'defective'];
  if (damageReasons.includes(reason) && order.item_type === 'digital') {
    rulesApplied.push('P7 — Conflicting request: a physical-damage claim was made for a digital item, which cannot arrive damaged.');
    audit.push(`Reason "${reason}" conflicts with the order record: ${order.item_name} is a digital item. Escalated for human review.`);
    return {
      decision: 'Escalated',
      rulesApplied,
      audit,
      customerMessage:
        'Thanks for your message. Something in the request doesn’t line up with the order — this was a digital item, which can’t arrive damaged — so a member of our support team will review it personally and get back to you.'
    };
  }

  // P4 — damaged / incorrect / defective within window.
  if (damageReasons.includes(reason)) {
    rulesApplied.push(`P4 — ${REASON_LABELS[reason]} reported within ${MAX_REFUND_DAYS} days; amount under ${money(HUMAN_REVIEW_THRESHOLD)}.`);
    audit.push(`Reason "${reason}" qualifies under P4. All checks passed; refund approved.`);
    return {
      decision: 'Approved',
      rulesApplied,
      audit,
      customerMessage:
        `Good news — your refund of ${money(amount)} for the ${order.item_name} has been approved. The money will be returned to your original payment method within 3–5 working days. Sorry for the trouble, and thanks for letting us know.`
    };
  }

  // P5 — changed mind.
  if (reason === 'changed_mind') {
    if (ageMs <= CHANGED_MIND_DAYS * DAY_MS) {
      rulesApplied.push(`P5 — Changed-mind refund within ${CHANGED_MIND_DAYS} days of ordering.`);
      audit.push(`Changed-mind request at ${age} days (<= ${CHANGED_MIND_DAYS}). Approved under P5.`);
      return {
        decision: 'Approved',
        rulesApplied,
        audit,
        customerMessage:
          `No problem — your refund of ${money(amount)} for the ${order.item_name} has been approved. The money will be returned to your original payment method within 3–5 working days.`
      };
    }
    rulesApplied.push(`P5 — Changed-mind refund after ${CHANGED_MIND_DAYS} days needs human review (this order is ${age} days old).`);
    audit.push(`Changed-mind request at ${age} days (> ${CHANGED_MIND_DAYS}). Escalated under P5.`);
    return {
      decision: 'Escalated',
      rulesApplied,
      audit,
      customerMessage:
        `Thanks for your message. Changed-mind refunds are automatic within ${CHANGED_MIND_DAYS} days of ordering, and this order is ${age} days old, so a member of our support team will review it and get back to you.`
    };
  }

  // P6 — late delivery.
  if (reason === 'late') {
    if (order.delivered_late) {
      rulesApplied.push('P6 — Order record confirms a late delivery.');
      audit.push('Delivery record shows this order arrived late. Approved under P6.');
      return {
        decision: 'Approved',
        rulesApplied,
        audit,
        customerMessage:
          `Sorry the delivery was late. Your refund of ${money(amount)} for the ${order.item_name} has been approved, and the money will be returned to your original payment method within 3–5 working days.`
      };
    }
    rulesApplied.push('P7 — Conflicting request: a late delivery was claimed, but the order record shows on-time delivery.');
    audit.push('Customer claimed late delivery; order record shows on-time delivery. Escalated for human review.');
    return {
      decision: 'Escalated',
      rulesApplied,
      audit,
      customerMessage:
        'Thanks for your message. Our records show this order was delivered on time, which doesn’t match the late-delivery claim, so a member of our support team will check the delivery details and get back to you.'
    };
  }

  // P8 — anything else.
  rulesApplied.push('P8 — Reason does not map to an automatic rule; a human needs to decide.');
  audit.push(`Reason "${reason}" has no automatic rule. Escalated under P8.`);
  return {
    decision: 'Escalated',
    rulesApplied,
    audit,
    customerMessage:
      'Thanks for your message. Your request doesn’t fit one of our automatic refund rules, so a member of our support team will review it personally and get back to you.'
  };
}

module.exports = {
  evaluate,
  REASON_LABELS,
  MAX_REFUND_DAYS,
  CHANGED_MIND_DAYS,
  HUMAN_REVIEW_THRESHOLD,
  POLICY_SUMMARY: [
    'P1 — Final-sale items are not eligible for refunds.',
    `P2 — Orders older than ${MAX_REFUND_DAYS} days cannot be refunded.`,
    `P3 — Refunds above $${HUMAN_REVIEW_THRESHOLD} require human review.`,
    `P4 — Damaged, incorrect or defective items within ${MAX_REFUND_DAYS} days may be approved.`,
    `P5 — Changed-mind refunds within ${CHANGED_MIND_DAYS} days may be approved; after that they need human review.`,
    `P6 — Late-delivery refunds are approved only when the order record shows a late delivery.`,
    'P7 — Suspicious or conflicting requests are escalated for human review (2+ requests in 90 days, a claim that cannot apply to the item, or a late claim contradicted by the order record).',
    'P8 — Any other reason is escalated for a human to decide.'
  ]
};
