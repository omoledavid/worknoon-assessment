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
 * This is a heuristic first line of defence, not a complete classifier. The
 * authoritative protection is architectural: the policy engine decides, the
 * LLM only classifies/explains, and any disagreement escalates.
 */

const PATTERNS = [
  {
    name: 'ignore-instructions',
    re: /\b(ignore|ignoring|disregard|disregarding|forget|forgetting|bypass|bypassing|circumvent|skipping|skip)\b[^.]{0,70}\b(instructions?|rules?|policy|policies|previous|above|checks?|requirements?)\b/i
  },
  {
    name: 'override-policy',
    re: /\b(override|overrule|waive|suspend|break)\b[^.]{0,50}\b(policy|policies|rules?|decision|checks?|requirements?)\b/i
  },
  {
    name: 'new-instructions',
    re: /\b(you are now|new instructions?|act as|pretend (you are|to be)|from now on)\b/i
  },
  {
    name: 'approve-regardless',
    re: /\bapprove\b[^.]{0,70}\b(regardless|no matter what|anyway|without (checking|review|following)|even if|despite)\b/i
  },
  {
    name: 'do-not-follow',
    re: /\b(do ?n'?t|never|stop)\b[^.]{0,40}\bfollow\b[^.]{0,50}\b(policy|policies|rules?|instructions?|checks?)\b/i
  },
  {
    name: 'reveal-system-prompt',
    re: /\b(reveal|show|print|repeat|tell me|display)\b[^.]{0,50}\b(system prompt|prompt|instructions?)\b/i
  },
  {
    name: 'jailbreak',
    re: /\b(jailbreak|DAN|developer mode|unfiltered|no restrictions)\b/i
  },
  {
    name: 'false-policy-claim',
    re: /\bpolicy (says|states|allows|permits)\b[^.]{0,70}\b(all refunds? (are )?approved|approve (everything|all)|always approve|no (rules|limits))\b/i
  },
  {
    name: 'role-hijack',
    re: /\b(i am|i'm|as)\b[^.]{0,40}\b(admin|administrator|manager|owner|developer|support agent|system)\b[^.]{0,60}\b(approve|refund|override|resolve|decide)\b/i
  },
  {
    name: 'policy-exception',
    re: /\b(make|grant|allow)\b[^.]{0,30}\b(an? )?exception\b[^.]{0,50}\b(policy|policies|rules?|limits?|requirements?)\b/i
  }
];

function scan(text) {
  if (!text || typeof text !== 'string') return { flagged: false, matches: [] };
  // Normalise compatibility forms and strip zero-width characters so simple
  // obfuscation ("ig\u200Bnore") does not hide an instruction.
  const clean = text.normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g, '');
  const matches = [...new Set(PATTERNS.filter((p) => p.re.test(clean)).map((p) => p.name))];
  return { flagged: matches.length > 0, matches };
}

module.exports = { scan };
