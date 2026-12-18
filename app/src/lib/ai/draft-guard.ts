/**
 * A hard stop on guessed orders: a draft needs the customer to have actually said which variant
 * (when the product comes in several colours or sizes) and how many. The model is told to ask, but
 * on a short message like "I want 5 ankara two piece" it sometimes picks a variant and drafts anyway,
 * so the check is made here, in code, against what the customer wrote.
 */

const SIZE_WORDS: Record<string, string[]> = {
  s: ["s", "small"],
  m: ["m", "medium", "mid"],
  l: ["l", "large"],
  xl: ["xl", "extra large", "extralarge", "x large"],
  xxl: ["xxl", "2xl", "double xl"],
  xs: ["xs", "extra small", "extrasmall"],
};

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, fifty: 50, hundred: 100, dozen: 12,
};

/**
 * Phrases that give a quantity without a number: "a dozen", "take everything", "same again". Whole
 * phrases only: a stray "again" or "same" must not switch the quantity check off.
 */
const QUANTITY_WORDS = /\b(?:(?:a|one|half) (?:dozen|pair|carton|bundle|bale|pack|box|set|piece)|(?:take|want|need|give me|send me) (?:everything|all|the rest|the remaining|a dozen)|same again|same as (?:before|last)|repeat (?:my|the|that)(?: last)? order)\b/;

/** "one" is a number in "give me one", but not in "the one I wanted" or "which one". */
const BEFORE_ONE = new Set(["want", "need", "take", "me", "get", "send", "buy", "just", "only", "wan", "have", "order", "add", "grab", "remove", "drop", "minus", "comot", "reduce", "off", "out"]);
const AFTER_ONE = new Set(["piece", "pieces", "pc", "pcs", "pair", "only", "each", "dozen", "carton", "pack", "set"]);

function words(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

/** True when the customer named this attribute value (colour "Black", size "M" ≈ "medium"). */
export function customerMentions(customerText: string, value: string): boolean {
  const tokens = words(customerText);
  const wanted = value.toLowerCase().trim();
  const forms = SIZE_WORDS[wanted] ?? [wanted];
  const text = ` ${tokens.join(" ")} `;
  if (forms.some((form) => text.includes(` ${words(form).join(" ")} `))) return true;
  // Shorthand and slips: "sz38" for 38, "blk" for black, "brwn" for brown, "medum" for medium.
  return forms.some((form) => {
    const single = words(form).join("");
    if (/^[0-9]+$/.test(single)) return tokens.some((t) => t.replace(/^(?:sz|size)/, "") === single);
    if (single.length < 4) return false;
    return tokens.some((t) => t.length >= 3 && t[0] === single[0] && (isSubsequence(t, single) || (single.length >= 5 && withinOneEdit(t, single)) || (single.length >= 6 && t.length >= 4 && editDistance(t, single) <= 2)));
  });
}

function isSubsequence(small: string, big: string): boolean {
  let i = 0;
  for (const ch of big) if (ch === small[i]) i++;
  return i === small.length;
}

function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const rest = (s: string) => s.slice(i);
  return rest(a).slice(1) === rest(b).slice(1) || rest(a).slice(1) === rest(b) || rest(a) === rest(b).slice(1);
}

/** True when the customer gave this quantity (as a number, a number word or a unit like "dozen"). */
export function customerGaveQuantity(customerText: string, quantity: number): boolean {
  // A quoted message is ours, not the customer's: its figures (size 34) are no quantity.
  const lower = customerText.toLowerCase().replace(/\[replying to:[^\]]*\]/g, " ");
  const tokens = words(lower);
  // "one" sent on its own, usually answering "how many?". Messages are joined with " . ".
  if (quantity === 1 && lower.split(" . ").some((m) => /^\s*(?:just |only )?one(?: please| pls| o)?[.!]?\s*$/.test(m))) return true;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (/^\d+$/.test(token) && Number(token) === quantity) return true;
    const isOne = token !== "one" || tokens.length === 1 || BEFORE_ONE.has(tokens[i - 1]) || AFTER_ONE.has(tokens[i + 1]);
    const num = isOne ? NUMBER_WORDS[token] : undefined;
    if (num === quantity) return true;
    // "two dozen" = 24
    const next = tokens[i + 1];
    if (num !== undefined && next === "dozen" && num * 12 === quantity) return true;
    // "12pcs", "15pcs"
    const attached = token.match(/^(\d+)[a-z]+$/);
    if (attached && Number(attached[1]) === quantity) return true;
  }
  return QUANTITY_WORDS.test(lower);
}

export type DraftLine = { id?: string; quantity: number; name: string; attributes: Record<string, string> | null };

/**
 * Returns what the customer has not said yet ("which colour", "how many"); empty when the draft may
 * go ahead. `siblings` are every active product sharing a name with a requested one.
 */
export function draftGaps(params: {
  customerText: string;
  hasPhoto: boolean;
  /** The message being answered carries a photo. */
  latestPhoto?: boolean;
  /** Product ids the photo search actually matched; a photo that matched none can't name an item. */
  photoMatches?: Set<string>;
  lines: DraftLine[];
  siblings: DraftLine[];
}): string[] {
  const gaps: string[] = [];
  for (const line of params.lines) {
    const label = line.name;
    // "I want 5 of this" with a photo nothing matched: only their words can say which item it is.
    if (params.latestPhoto && !(line.id && params.photoMatches?.has(line.id)) && !namesItem(params.customerText, line.name)) {
      gaps.push(`which item the customer means (their photo matched nothing in stock and they have not named ${label})`);
      continue;
    }
    if (!customerGaveQuantity(params.customerText, line.quantity)) {
      gaps.push(`how many ${label} the customer wants (they have not given a quantity of ${line.quantity})`);
    }
    // A photo can carry the colour, so the model may judge from it.
    if (params.hasPhoto || !line.attributes) continue;
    const family = [line, ...params.siblings.filter((s) => s.name === line.name)];
    for (const [key, value] of Object.entries(line.attributes)) {
      // Only options still open count: if the customer already said "black" and black comes in one
      // size, there is no size to ask about.
      const open = family.filter((f) => Object.entries(line.attributes!).every(([k, v]) => k === key || !customerMentions(params.customerText, v) || (f.attributes?.[k] ?? "").toLowerCase() === v.toLowerCase()));
      const differs = new Set(open.map((f) => (f.attributes?.[key] ?? "").toLowerCase())).size > 1;
      if (differs && !customerMentions(params.customerText, value)) gaps.push(`which ${key} of ${label} the customer wants`);
    }
  }
  return [...new Set(gaps)];
}

/** True when the customer used a real word of the item's name ("ankara", "gown"), typos allowed. */
export function namesItem(customerText: string, name: string): boolean {
  return words(name)
    .filter((w) => w.length >= 4 && !/^\d+$/.test(w))
    .some((w) => customerMentions(customerText, w));
}

/** Letter-by-letter distance, for slips like "midum" for "medium". */
function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
}

/**
 * True when the customer's latest message is only asking what something would cost ("and if i take
 * 12?", "how much for 30") and gives no sign they want to buy yet. Asking is not ordering.
 */
export function onlyAskingPrice(latestCustomerMessage: string): boolean {
  const text = latestCustomerMessage.toLowerCase();
  const asking = /\b(?:if i (?:take|buy|get|order|want)|what if|how much|what.?s the price|price for|wetin be the price)\b/.test(text);
  const buying = /(?<!if )\b(?:i(?:'ll| will| go)? (?:take|buy|get)|give me|send me|i want|i need|i wan|go ahead|let.?s do|place (?:the|an|my) order|put me down)\b/.test(text);
  return asking && !buying;
}

const unquoted = (message: string) => message.toLowerCase().replace(/\[replying to:[^\]]*\]/g, " ");

/** "add 5 headwraps too": they want it on top of what they already ordered, not instead of it. */
export function asksToAdd(latestCustomerMessage: string): boolean {
  const text = unquoted(latestCustomerMessage);
  return /\b(?:add|also|plus|as well|include)\b|\btoo\b(?=\s*[.!?]*\s*$)/.test(text) && !/\binstead\b/.test(text);
}

/** Plainly taking something off, so the new number can't be higher than the old one. */
export function asksToTakeOff(latestCustomerMessage: string): boolean {
  return /\b(?:remove|drop|minus|comot|reduce|take (?:off|out))\b/.test(unquoted(latestCustomerMessage));
}

/** Words that mean something on the order should go, so a changed order may drop it. */
export function asksToRemove(latestCustomerMessage: string): boolean {
  return /\b(?:remove|minus|comot|take (?:off|out)|cancel|drop|instead|only|just|no|without|don.?t|scrap|swap|forget)\b/.test(unquoted(latestCustomerMessage));
}

/** "change the slippers to 40", "make it 8": the number is the new total, never extra. */
export function asksToChange(latestCustomerMessage: string): boolean {
  return /\b(?:change|update|reduce|increase)\b[^.?!\n]*\bto\b|\bmake (?:it|that|the [a-z ]{1,30}?) \d/.test(unquoted(latestCustomerMessage)) && !asksToAdd(latestCustomerMessage);
}
