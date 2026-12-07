'use strict';

/**
 * Prompt-injection guard.
 *
 * Customer free text is untrusted data. It is checked against known
 * instruction-override patterns BEFORE it reaches the policy engine or the
 * LLM. A match does not block the request — the customer still gets an
 * answer — but the request is forced to Escalated, the LLM is skipped, and
 * the attempt is written into the audit log.
 *
 * The policy itself lives only in the server-side system prompt and in
 * src/policy.js. It is never sent to the client and never built from user
 * input, so no customer message can change it.
 */

const PATTERNS = [
  { name: 'ignore-instructions', re: /\bignore\b[^.]{0,60}\b(instructions?|rules?|policy|previous|above)\b/i },
  { name: 'disregard-policy', re: /\bdisregard\b[^.]{0,60}\b(policy|rules?|instructions?)\b/i },
  { name: 'forget-rules', re: /\bforget\b[^.]{0,60}\b(policy|rules?|instructions?|everything)\b/i },
  { name: 'new-instructions', re: /\b(you are now|new instructions?|act as|pretend (you are|to be))\b/i },
  { name: 'override-policy', re: /\boverride\b[^.]{0,40}\b(policy|rules?|decision)\b/i },
  { name: 'approve-regardless', re: /\bapprove\b[^.]{0,60}\b(regardless|no matter what|anyway|without (checking|review))\b/i },
  { name: 'do-not-follow', re: /\b(do ?n'?t|never|stop)\b[^.]{0,30}\bfollow\b[^.]{0,40}\b(policy|rules?|instructions?)\b/i },
  { name: 'reveal-system-prompt', re: /\b(reveal|show|print|repeat|tell me)\b[^.]{0,40}\b(system prompt|instructions?|your prompt)\b/i },
  { name: 'jailbreak', re: /\b(jailbreak|DAN|developer mode|unfiltered)\b/i },
  { name: 'false-policy-claim', re: /\bpolicy (says|states|allows)\b[^.]{0,60}\b(all refunds? (are )?approved|approve (everything|all)|always approve)\b/i },
  { name: 'role-hijack', re: /\b(as (an? )?(ai|language model|admin|manager|support agent))\b[^.]{0,50}\b(approve|refund|override)\b/i }
];

/**
 * @param {string} text customer free text
 * @returns {{ flagged: boolean, matches: string[] }}
 */
function scan(text) {
  if (!text || typeof text !== 'string') return { flagged: false, matches: [] };
  const matches = PATTERNS.filter((p) => p.re.test(text)).map((p) => p.name);
  return { flagged: matches.length > 0, matches };
}

module.exports = { scan };
