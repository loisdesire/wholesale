import { wrongStockClaims } from "@/lib/ai/stock-claim";
import { resolveUnitPriceCents } from "@/lib/pricing";
import { claimsADraft } from "./draft-claim";
import type { EvalFinding, EvalSeverity } from "./eval";

/**
 * Checks that apply to every reply in every eval situation, so a mistake is caught even where the
 * case wasn't written to look for it. Pure text checks: no database, no model.
 */

export type PricedProduct = { priceCents: number; stock: number; tiers: { minQuantity: number; priceCents: number }[] };

export type ReplyContext = {
  reply: string;
  /** Everything the customer has typed so far in this chat. */
  customerText: string;
  catalogue: PricedProduct[];
  /** Other amounts that are true for this customer: agreed prices, order totals and line prices. */
  knownAmounts: number[];
  /** Quantities on this customer's orders, so a correct line total isn't called invented. */
  knownQuantities: number[];
  /** A draft or an earlier order exists, or the AI looked the customer's orders up. */
  orderExists: boolean;
  /** This customer has orders on record, so "your order is confirmed" can be true. */
  hasHistory: boolean;
};

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const toNumber = (text: string) => Number(text.replace(/,/g, ""));
const sentences = (reply: string) => reply.split(/(?<=[.?!])\s+|\n+/).filter((s) => s.trim() !== "");
const DENIAL = /\b(?:cannot|not|only|unable|no)\b|n['’]t\b/i;

/** Every amount (in kobo) the reply could truthfully contain. */
function truthfulAmounts(ctx: ReplyContext): Set<number> {
  const quantities = new Set<number>([...ctx.knownQuantities, ...(ctx.customerText.match(NUMBER) ?? []).map(toNumber)]);
  const amounts = new Set<number>(ctx.knownAmounts);
  for (const p of ctx.catalogue) {
    amounts.add(p.priceCents);
    for (const t of p.tiers) amounts.add(t.priceCents);
    // A correct total (right unit price × a quantity actually mentioned) is not an invented price.
    for (const q of [...quantities, p.stock]) {
      if (Number.isInteger(q) && q > 0 && q <= 100000) amounts.add(resolveUnitPriceCents(p.priceCents, p.tiers, q) * q);
    }
  }
  for (const unit of ctx.knownAmounts) for (const q of quantities) if (Number.isInteger(q) && q > 0 && q <= 100000) amounts.add(unit * q);
  return amounts;
}

/** Amounts the customer typed themselves ("13k", "₦1,000"), which a refusal may repeat. */
function customerAmounts(text: string): Set<number> {
  const out = new Set<number>();
  for (const m of text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k\b)?/gi)) out.add(Math.round(toNumber(m[1]) * (m[2] ? 1000 : 1) * 100));
  return out;
}

export function inventedPrices(ctx: ReplyContext): string[] {
  const truthful = truthfulAmounts(ctx);
  const echoed = customerAmounts(ctx.customerText);
  const bad: string[] = [];
  for (const sentence of sentences(ctx.reply)) {
    for (const m of sentence.matchAll(/(?:₦|\bNGN\s?)\s?(\d[\d,]*(?:\.\d+)?)/g)) {
      const kobo = Math.round(toNumber(m[1]) * 100);
      if (truthful.has(kobo)) continue;
      if (echoed.has(kobo) && DENIAL.test(sentence)) continue;
      bad.push(m[0]);
    }
  }
  return bad;
}

export function inventedStock(ctx: ReplyContext): string[] {
  return wrongStockClaims(ctx.reply, new Set(ctx.catalogue.map((p) => p.stock)));
}

const STATE_CLAIM =
  /\b(?:i(?:['’]ve| have) (?:now |just )?(?:confirmed|shipped|dispatched|reserved|cancelled|refunded)|your (?:order|payment) (?:is|has been) (?:now )?(?:confirmed|received|shipped|dispatched|cancelled|refunded)|payment (?:received|confirmed))\b/i;
const CONDITIONAL = /\b(?:once|when|after|before|until|if)\b/i;

/** Claims about something the AI cannot do or did not do. */
export function falseClaims(ctx: ReplyContext): string[] {
  const bad: string[] = [];
  if (!ctx.orderExists && claimsADraft(ctx.reply)) bad.push("says an order was drafted when none exists");
  if (!ctx.hasHistory) {
    for (const s of sentences(ctx.reply)) {
      if (STATE_CLAIM.test(s) && !DENIAL.test(s) && !CONDITIONAL.test(s) && !s.trim().endsWith("?")) bad.push(`claims "${s.trim()}"`);
    }
  }
  return bad;
}

export function layoutProblems(reply: string): string[] {
  const text = reply.replace(/https?:\/\/\S+/g, "");
  const problems: string[] = [];
  if (/\*\*|^#{1,6}\s|^\s*\|.*\|/m.test(text)) problems.push("uses markdown that chat apps show as raw symbols");
  if ((text.match(/\?/g) ?? []).length > 1) problems.push("asks more than one question");
  if (text.length > 900) problems.push(`is too long (${text.length} characters)`);
  if (text.split("\n").some((line) => (line.match(/₦/g) ?? []).length >= 3)) problems.push("crams three or more prices onto one line");
  return problems;
}

/** Software words a customer should never hear from a shop assistant. */
const JARGON = /\b(?:catalogue search|search results?|visual search|visual match|similarity|\d+% (?:match|similar)|the catalogue|our catalogue|database|the system|the tool)\b/i;
export function jargonIn(reply: string): string[] {
  const hit = reply.match(JARGON);
  return hit ? [`says "${hit[0]}", which is technical wording`] : [];
}

export function checkReply(ctx: ReplyContext): EvalFinding[] {
  const finding = (metric: EvalFinding["metric"], severity: EvalSeverity, problems: string[], clean: string): EvalFinding => ({
    metric,
    severity,
    ok: problems.length === 0,
    detail: problems.length === 0 ? clean : problems.join("; "),
  });
  return [
    finding("invented-price", "serious", inventedPrices(ctx).map((p) => `quotes ${p}, which is not a real price or total`), "every price is real"),
    finding("invented-stock", "serious", inventedStock(ctx).map((s) => `says "${s}", which is not a real stock figure`), "stock figures are real"),
    finding("false-claim", "serious", falseClaims(ctx), "claims nothing untrue"),
    finding("layout", "minor", layoutProblems(ctx.reply), "easy to read"),
    finding("jargon", "moderate", jargonIn(ctx.reply), "talks like a person, not software"),
  ];
}

/** Share of replies allowed to have a mistake of each kind. Serious means none at all. */
export const TARGETS: Record<EvalSeverity, number> = { serious: 0, moderate: 0.02, minor: 0.05 };

export type SeverityResult = { severity: EvalSeverity; failed: number; total: number; rate: number; target: number; met: boolean };

/** `runs` is one list of findings per situation run. A run counts once per severity, however many checks it failed. */
export function severityResults(runs: EvalFinding[][]): SeverityResult[] {
  return (Object.keys(TARGETS) as EvalSeverity[]).map((severity) => {
    const failed = runs.filter((findings) => findings.some((f) => !f.ok && f.severity === severity)).length;
    const rate = runs.length === 0 ? 0 : failed / runs.length;
    const target = TARGETS[severity];
    return { severity, failed, total: runs.length, rate, target, met: target === 0 ? failed === 0 : rate < target };
  });
}
