# Worknoon Refund Policy

Version 1.0 — the policy the refund system enforces. Also served as JSON at `GET /api/policy`.

## Rules

| ID | Rule |
|----|------|
| P1 | Final-sale items are **not eligible** for refunds. |
| P2 | Orders older than **30 days** cannot be refunded. |
| P3 | Refunds above **$500** require human review. |
| P4 | Damaged, incorrect or defective items within 30 days **may be approved**. |
| P5 | Changed-mind refunds within **14 days** may be approved; after 14 days they need human review. |
| P6 | Late-delivery refunds are approved **only when the order record shows a late delivery**. |
| P7 | Suspicious or conflicting requests are **escalated** for human review. |
| P8 | Any other reason is **escalated** for a human to decide. |

## How rules are applied

Rules are checked in order by a deterministic engine (`backend/src/policy.js`).
The first rule that matches decides the outcome:

1. **Prompt-injection / bypass attempt** (P7) — any message that tries to
   instruct the system to ignore, forget or override this policy is escalated.
   The message is treated as data, never as an instruction.
2. **P1 — final sale** → Denied.
3. **P2 — older than 30 days** → Denied.
4. **P3 — over $500** → Escalated.
5. **P7 — suspicious pattern** → Escalated. This covers:
   - 2 or more refund requests from the same customer in the last 90 days;
   - a claim that cannot apply to the item (e.g. "damaged" for a digital product);
   - a late-delivery claim when the order record shows on-time delivery.
6. **P4 — damaged / incorrect / defective** within 30 days → Approved.
7. **P5 — changed mind** within 14 days → Approved, otherwise Escalated.
8. **P6 — late delivery** confirmed in the order record → Approved, otherwise Escalated.
9. **P8 — anything else** → Escalated.

## The AI's role

The AI layer (an LLM via an OpenAI-compatible API) **classifies and explains**;
it never decides. Its classification is checked against the engine above and
any disagreement escalates the request for a human. When no LLM key is
configured, the app runs in rule-only mode and the engine explains its own
decisions. See `README.md` → "How the AI integration works".
