/**
 * Spots a reply that tells the customer an order is drafted (or is being drafted right now). The
 * engine checks it against what actually happened: a customer must never be told about an order
 * that doesn't exist.
 */
const CLAIM =
  /\bi(?:['’]ll| will| am|['’]m)\s+(?:now\s+)?draft(?:ing)?\b[^.?!\n]*\bnow\b|\bi(?:['’]ve| have)?\s+(?:now\s+|just\s+)?drafted\b|\b(?:has|have) been drafted\b|\bis (?:now )?drafted\b|\bi(?:['’]ve| have)\s+(?:now\s+|just\s+)?(?:logged|recorded|noted)\b|\b(?:order|request) (?:is|has been) (?:now )?(?:logged|recorded)\b/i;
// "If you like, I'll draft it now", "nothing has been drafted": an offer or a denial, not a claim.
const OFFER_OR_DENIAL = /\b(?:if|once|when|after|would|shall|say|not|nothing|no order)\b|n['’]t\b/i;

export function claimsADraft(reply: string): boolean {
  return reply
    .split(/(?<=[.?!])\s+|\n+/)
    .some((sentence) => CLAIM.test(sentence) && !sentence.trim().endsWith("?") && !OFFER_OR_DENIAL.test(sentence));
}
