/**
 * Spots a reply that leaves the customer expecting a person: "I'll check with the team", "someone
 * will get back to you". The AI is told to say this when it has no information (delivery, returns,
 * payment details), so the chat has to be put in front of staff or nobody ever follows up.
 */
const PROMISE = [
  // "I've flagged this for the team", "I'm passing you to the team": the chat must really be flagged.
  /\b(?:i(?:['’]ve| have)|i(?:['’]m| am)|we(?:['’]ve| have)) (?:flagged|flagging|passing|passed|forwarded|forwarding)\b[^.?!\n]{0,70}\b(?:team|staff)\b/i,
  /\bso (?:the|our) (?:team|staff)\b[^.?!\n]{0,30}\b(?:can|could|may)\b/i,
  /\b(?:check|confirm|verify|find out)\b[^.?!\n]{0,60}\bwith (?:the|our) team\b/i,
  /\bget back to you\b/i,
  /\b(?:(?:the|our) team|(?:a |our |one of our )?(?:staff(?: member)?|colleague)|someone|somebody) (?:will|to) (?:(?:need|have) to )?(?:\w+ )?(?:check|verify|get back|reply|respond|follow up|contact|reach|let you know|advise|help|look|send|cancel|sort)/i,
  /\b(?:team|staff(?: member)?|someone|somebody) will (?:(?:need|have) to )?(?:\w+ )?confirm\b[^.?!\n]{0,60}\b(?:payment|transfer|delivery|fee|account|return|refund|address|date|availability|restock|cancel)/i,
  /\b(?:i|we)(?:['’]ll| will) (?:(?:need|have) to )?(?:\w+ )?(?:check|find out|ask|get back|follow up|let you know)\b/i,
  /\blet me (?:\w+ )?(?:check|find out|confirm)\b/i,
];
/** "A staff member will confirm" is the normal ending for a draft order; without one it is a promise. */
const WILL_CONFIRM = /\b(?:team|staff(?: member)?|someone|somebody) will (?:(?:need|have) to )?(?:\w+ )?confirm\b/i;
/** "If you send the reference, I'll check it" waits on the customer, not on staff. */
const WAITS_ON_CUSTOMER = /\b(?:if|once|when) you\b/i;

/** "I just transferred 50k", "I don pay": only staff can check that money arrived. */
export function claimsPayment(customerMessage: string): boolean {
  return /\b(?:i(?:['’]ve| have| just| don| don already)? ?(?:transferred|paid|sent (?:the |you )?(?:money|payment|transfer))|i (?:don|have|just) pay|payment (?:is )?done|made (?:the )?(?:payment|transfer))\b/i.test(customerMessage);
}

export function promisesFollowUp(reply: string, options: { hasDraft: boolean }): boolean {
  return reply
    .split(/(?<=[.?!])\s+|\n+/)
    .filter((sentence) => !sentence.trim().endsWith("?") && !WAITS_ON_CUSTOMER.test(sentence))
    .some((sentence) => PROMISE.some((p) => p.test(sentence)) || (!options.hasDraft && WILL_CONFIRM.test(sentence)));
}
