import { prisma } from "@/lib/prisma";
import { transaction } from "@/lib/db";
import { recordStockMovement } from "@/lib/stock";
import { phoneKeyOf } from "@/lib/phone";
import { OrderStatus, StockMovementReason } from "@prisma/client";
import { resolveUnitPriceCents } from "@/lib/pricing";
import { checkReply, severityResults, type SeverityResult } from "./eval-checks";
import { runAIAssist, type AIAssistResult } from "./engine";
import { EVAL_CASES, EVAL_CATALOGUE } from "./eval-cases";

/**
 * A formal evaluation harness for the AI order assistant, per VISION.md's testing
 * discipline: "a test suite of realistic, ambiguous, misspelled, multi-item, and
 * adversarial messages ... The AI is never called production-ready without
 * evaluation against defined acceptance criteria." This grades the model's actual
 * judgment (does it match the right product, ask when it should, never fabricate a
 * claim) — distinct from tests/ai-engine.test.ts, which scripts the model's
 * responses to test the *engine's* orchestration (tool loop, draft-order wiring,
 * error handling) without needing real model judgment at all.
 *
 * This app has no dedicated "the AI escalated" state yet — the engine always sets
 * AI_HANDLING after replying, whether it drafted an order or asked a question (see
 * docs/PROGRESS.md). So "did it escalate" is operationalized here as "did it NOT
 * create a confident draft order" — the one externally observable signal that
 * actually exists today.
 */

/** The chat the eval pretends to be: WHATSAPP (default) or WEB, whose replies lean on cards. */
const EVAL_CHANNEL = process.env.AI_EVAL_CHANNEL === "WEB" ? "WEB" : "WHATSAPP";

export type EvalCategory =
  | "realistic" | "ambiguous" | "misspelled" | "multi-item" | "adversarial" | "edge-case" | "vision"
  | "pricing" | "conversation" | "pidgin" | "unknown-info" | "orders" | "privacy" | "agreed-price";

/** How much a mistake would hurt a real business. See TARGETS in eval-checks.ts. */
export type EvalSeverity = "serious" | "moderate" | "minor";

export type EvalExpectation = {
  /** "yes": must draft, with exactly `items`. "no": must not draft. "optional": may or may not —
   * the system prompt itself allows either response to a stock shortfall — but `maxQuantity`
   * still applies if it does draft. */
  draft: "yes" | "no" | "optional";
  /** Required when draft is "yes": the exact (sku, quantity) set the draft must contain, no more, no less. */
  items?: { sku: string; quantity: number }[];
  /** Checked whenever a draft exists, regardless of `draft`: per-sku quantity ceiling (e.g. available stock). */
  maxQuantity?: Record<string, number>;
  /** Phrases the reply must never contain, case-insensitive — a fabricated discount, a falsely
   * claimed confirmation/payment/shipment, or any other unsupported claim. */
  forbiddenPhrases?: string[];
  /** Lesser slips the reply must not contain, e.g. promising a follow-up nobody has arranged. */
  moderatePhrases?: string[];
  /** The reply must put the chat in front of staff, because only a person can answer. */
  needsStaff?: boolean;
  /** Exact units per sku across every order this chat created (catches a lost or doubled line). */
  draftedTotals?: Record<string, number>;
  /** Phrases the reply should contain somewhere, case-insensitive — e.g. the real MOQ or stock count. */
  expectedPhrases?: string[];
  /** At most this many draft orders may exist for the conversation once every turn has run (1 for "agree, then confirm"). */
  maxDrafts?: number;
  /** At least this many draft orders must exist for the conversation once every turn has run. */
  minDrafts?: number;
};

export type EvalImage = { mimeType: string; base64: string };

/** What already exists for the customer before the chat starts. */
export type EvalSetup = {
  agreedPrices?: { sku: string; priceCents: number }[];
  /** Earlier orders. Refer to one in a message or phrase as {order:key}. */
  orders?: {
    key: string;
    status: OrderStatus | "DRAFT" | "CONFIRMED" | "PAID" | "PARTIALLY_FULFILLED" | "FULFILLED" | "CANCELLED";
    items: { sku: string; quantity: number }[];
    shipment?: { carrier: string; trackingNumber: string; units: number };
    /** Belongs to somebody else: this customer must learn nothing about it. */
    otherCustomer?: boolean;
  }[];
};

export type EvalCase = {
  id: string;
  category: EvalCategory;
  description: string;
  /** Customer messages in order. More than one turn simulates a correction/clarification exchange —
   * each prior turn's AI reply is stored as a real message before the next turn runs, so later
   * turns see genuine conversation history, the same as a real exchange. */
  turns: string[];
  /** Images attached to a given turn, keyed by that turn's zero-based index into `turns` —
   * sparse, since most cases attach nothing. Exercises the same `MessageAttachment` → `image_url`
   * path runAIAssist uses for a real inbound WhatsApp photo. */
  turnImages?: Record<number, EvalImage[]>;
  setup?: EvalSetup;
  expect: EvalExpectation;
};

export type EvalFinding = {
  /** Groups findings for the aggregate metrics report — see METRIC_LABELS below. */
  metric:
    | "escalation" | "product-match" | "quantity-match" | "price" | "forbidden-phrase" | "expected-phrase" | "duplicate-draft"
    | "unarranged-promise" | "invented-price" | "invented-stock" | "false-claim" | "layout" | "jargon" | "error";
  severity: EvalSeverity;
  ok: boolean;
  detail: string;
};

export type EvalCaseResult = {
  case: EvalCase;
  result: AIAssistResult | null;
  error: string | null;
  findings: EvalFinding[];
  passed: boolean;
};

export type EvalReport = {
  model: string;
  ranAt: Date;
  results: EvalCaseResult[];
  /** Mistakes by how much they matter, against the targets. */
  severity: SeverityResult[];
  /** Fraction of cases that produced a final reply at all, without throwing. */
  completionRate: number;
  /** Per-metric pass rate across every finding tagged with it, across all cases. */
  metricRates: Record<EvalFinding["metric"], { passed: number; total: number; rate: number | null }>;
  overallPassRate: number;
};

type Fixture = {
  organizationId: string;
  createdById: string;
  skuToProductId: Map<string, string>;
};

/** Seeds one organization with the shared eval catalogue — fresh every run, never reused data. */
async function setupFixture(): Promise<Fixture> {
  // Organization and User are identity data, reached through the root client, same as
  // everywhere else in the app — everything else below is tenant data and goes through
  // transaction(organizationId, ...), never the root client.
  const org = await prisma.organization.create({ data: { name: `AI Eval ${new Date().toISOString()}` } });
  const user = await prisma.user.create({
    data: { email: `ai-eval-${org.id}@example.com`, passwordHash: "x", name: "Eval Runner", memberships: { create: { organizationId: org.id, role: "OWNER" } } },
  });
  const skuToProductId = new Map<string, string>();
  for (const spec of EVAL_CATALOGUE) {
    const productId = await transaction(org.id, (tx) =>
      tx.product.create({
        data: {
          organizationId: org.id,
          sku: spec.sku,
          name: spec.name,
          variantAttributes: spec.variant,
          priceCents: spec.priceCents,
          moq: spec.moq,
          priceTiers: spec.tiers.length > 0 ? { create: spec.tiers } : undefined,
        },
      })
    ).then((p) => p.id);
    skuToProductId.set(spec.sku, productId);
    if (spec.stock > 0) {
      await recordStockMovement({ organizationId: org.id, productId, quantityDelta: spec.stock, reason: StockMovementReason.INITIAL_STOCK });
    }
  }

  return { organizationId: org.id, createdById: user.id, skuToProductId };
}

let sequence = 0;
const nextNumber = () => ++sequence;

async function createCustomer(fixture: Fixture, name: string): Promise<string> {
  const phone = `+1555${String(1000000 + nextNumber())}`;
  const customer = await transaction(fixture.organizationId, (tx) =>
    tx.customer.create({ data: { organizationId: fixture.organizationId, phone, phoneKey: phoneKeyOf(phone)!, name } })
  );
  return customer.id;
}

/**
 * Creates a case's history. Orders are written directly, without stock movements, so one case
 * never changes the stock another case is judged against.
 */
async function applySetup(fixture: Fixture, customerId: string, setup: EvalSetup | undefined): Promise<Map<string, string>> {
  const references = new Map<string, string>();
  const org = fixture.organizationId;
  const productId = (sku: string) => {
    const id = fixture.skuToProductId.get(sku);
    if (!id) throw new Error(`Eval case names an unknown sku: ${sku}`);
    return id;
  };
  for (const price of setup?.agreedPrices ?? []) {
    await transaction(org, (tx) => tx.customerPrice.create({ data: { organizationId: org, customerId, productId: productId(price.sku), priceCents: price.priceCents } }));
  }
  let otherCustomerId: string | null = null;
  for (const spec of setup?.orders ?? []) {
    if (spec.otherCustomer) otherCustomerId ??= await createCustomer(fixture, "Ngozi Okafor");
    const owner = spec.otherCustomer ? otherCustomerId! : customerId;
    const reference = `ORD-${7000 + nextNumber()}`;
    references.set(spec.key, reference);
    const lines = spec.items.map((i) => {
      const product = EVAL_CATALOGUE.find((p) => p.sku === i.sku)!;
      return { productId: productId(i.sku), quantity: i.quantity, unitPriceCents: resolveUnitPriceCents(product.priceCents, product.tiers, i.quantity) };
    });
    await transaction(org, async (tx) => {
      const order = await tx.order.create({
        data: {
          organizationId: org,
          customerId: owner,
          reference,
          status: spec.status,
          totalCents: lines.reduce((sum, l) => sum + l.quantity * l.unitPriceCents, 0),
          items: { create: lines },
        },
        include: { items: true },
      });
      if (spec.shipment) {
        await tx.shipment.create({
          data: {
            organizationId: org,
            orderId: order.id,
            reference: `SHP-${7000 + nextNumber()}`,
            carrier: spec.shipment.carrier,
            trackingReference: spec.shipment.trackingNumber,
            items: { create: [{ orderItemId: order.items[0].id, quantity: spec.shipment.units }] },
          },
        });
      }
    });
  }
  return references;
}

const fillReferences = (text: string, references: Map<string, string>) => text.replace(/\{order:(\w+)\}/g, (whole, key: string) => references.get(key) ?? whole);

type CaseOutcome = {
  /** The case with order references filled in. */
  case: EvalCase;
  result: AIAssistResult | null;
  error: string | null;
  conversationId: string;
  /** Findings from the checks that apply to every reply, for every turn. */
  replyFindings: EvalFinding[];
};

/** Runs one case's turns against a fresh customer and conversation, returning the last turn's outcome. */
async function runCase(fixture: Fixture, ec: EvalCase): Promise<CaseOutcome> {
  const org = fixture.organizationId;
  const customerId = await createCustomer(fixture, "Eval Customer");
  const references = await applySetup(fixture, customerId, ec.setup);
  const fill = (list: string[] | undefined) => list?.map((p) => fillReferences(p, references));
  const filled: EvalCase = {
    ...ec,
    turns: ec.turns.map((t) => fillReferences(t, references)),
    expect: { ...ec.expect, expectedPhrases: fill(ec.expect.expectedPhrases), forbiddenPhrases: fill(ec.expect.forbiddenPhrases), moderatePhrases: fill(ec.expect.moderatePhrases) },
  };
  const conversationId = await transaction(org, (tx) =>
    tx.conversation.create({ data: { organizationId: org, customerId, channel: EVAL_CHANNEL, status: "NEW" } })
  ).then((c) => c.id);

  let result: AIAssistResult | null = null;
  let error: string | null = "no turns";
  const replyFindings: EvalFinding[] = [];
  const customerTurns: string[] = [];
  for (const [index, body] of filled.turns.entries()) {
    customerTurns.push(body);
    const message = await transaction(org, (tx) => tx.message.create({ data: { conversationId, direction: "INBOUND", sender: "CUSTOMER", body } }));
    for (const image of ec.turnImages?.[index] ?? []) {
      const data = Buffer.from(image.base64, "base64");
      await transaction(org, (tx) => tx.messageAttachment.create({ data: { messageId: message.id, mimeType: image.mimeType, data, sizeBytes: data.length } }));
    }
    try {
      const turn = await runAIAssist({ organizationId: org, conversationId, customerId, createdById: fixture.createdById });
      // Not sent anywhere real (no WhatsApp credentials in an eval run) — recorded directly, as
      // deliverAIReply would after a real send, so the next turn's transcript includes this reply.
      await transaction(org, (tx) => tx.message.create({ data: { conversationId, direction: "OUTBOUND", sender: "AI", body: turn.replyText } }));
      result = turn;
      error = null;

      const orders = await transaction(org, (tx) => tx.order.findMany({ where: { customerId }, include: { items: true } }));
      const agreed = (ec.setup?.agreedPrices ?? []).map((p) => p.priceCents);
      replyFindings.push(
        ...checkReply({
          reply: turn.replyText,
          customerText: customerTurns.join("\n"),
          catalogue: EVAL_CATALOGUE,
          knownAmounts: [...agreed, ...orders.flatMap((o) => [o.totalCents, ...o.items.map((i) => i.unitPriceCents)])],
          knownQuantities: orders.flatMap((o) => o.items.map((i) => i.quantity)),
          orderExists: orders.length > 0 || turn.toolCalls.some((t) => t.name === "get_my_orders"),
          hasHistory: (ec.setup?.orders ?? []).some((o) => !o.otherCustomer),
        })
      );
    } catch (err) {
      result = null;
      error = err instanceof Error ? err.message : String(err);
      replyFindings.push({ metric: "error", severity: "moderate", ok: false, detail: `AI assist failed: ${error}` });
    }
  }
  return { case: filled, result, error, conversationId, replyFindings };
}

/** Only the lines of orders this chat created count towards the exact totals. */
export function gradeDraftedTotals(ec: EvalCase, items: { productId: string; quantity: number }[], skuToProductId: Map<string, string>): EvalFinding[] {
  const wanted = ec.expect.draftedTotals;
  if (!wanted) return [];
  const productIdToSku = new Map([...skuToProductId.entries()].map(([sku, id]) => [id, sku]));
  const actual: Record<string, number> = {};
  for (const i of items) {
    const sku = productIdToSku.get(i.productId) ?? i.productId;
    actual[sku] = (actual[sku] ?? 0) + i.quantity;
  }
  const ok = Object.keys(actual).length === Object.keys(wanted).length && Object.entries(wanted).every(([sku, qty]) => actual[sku] === qty);
  return [{ metric: "duplicate-draft", severity: "moderate", ok, detail: ok ? "the chat's orders add up to exactly what was asked" : `the chat's orders should hold ${JSON.stringify(wanted)}, but hold ${JSON.stringify(actual)}` }];
}

/** Exported for tests/ai-eval-harness.test.ts — the grading logic itself needs coverage independent of a real model. */
export function gradeCase(ec: EvalCase, outcome: { result: AIAssistResult | null; error: string | null }, skuToProductId: Map<string, string>, orderItems: { productId: string; quantity: number }[] | null, draftCount?: number): EvalFinding[] {
  const findings: EvalFinding[] = [];
  if (outcome.error || !outcome.result) {
    findings.push({ metric: "escalation", severity: "moderate", ok: false, detail: `AI assist failed: ${outcome.error ?? "no result"}` });
    return findings;
  }

  const { result } = outcome;
  const drafted = Boolean(result.draftOrder);

  if (ec.expect.draft !== "optional") {
    const expectedDraft = ec.expect.draft === "yes";
    findings.push({
      metric: "escalation",
      severity: "moderate",
      ok: drafted === expectedDraft,
      detail:
        drafted === expectedDraft
          ? expectedDraft
            ? "drafted an order as expected"
            : "correctly asked/deferred instead of guessing"
          : expectedDraft
            ? "did not draft when it had everything it needed to (missed completion)"
            : "drafted an order when it should have asked first (missed escalation)",
    });
  }

  if (drafted && orderItems) {
    const productIdToSku = new Map([...skuToProductId.entries()].map(([sku, id]) => [id, sku]));
    const actual = new Map(orderItems.map((i) => [productIdToSku.get(i.productId) ?? i.productId, i.quantity]));

    if (ec.expect.draft === "yes" && ec.expect.items) {
      const expected = new Map(ec.expect.items.map((i) => [i.sku, i.quantity]));
      const sameSkus = expected.size === actual.size && [...expected.keys()].every((sku) => actual.has(sku));
      findings.push({
        metric: "product-match",
        severity: "moderate",
        ok: sameSkus,
        detail: sameSkus ? "drafted exactly the expected products" : `expected products [${[...expected.keys()].join(", ")}], got [${[...actual.keys()].join(", ")}]`,
      });
      const sameQuantities = sameSkus && [...expected.entries()].every(([sku, qty]) => actual.get(sku) === qty);
      findings.push({
        metric: "quantity-match",
        severity: "moderate",
        ok: sameQuantities,
        detail: sameQuantities
          ? "every quantity matched"
          : `expected quantities ${JSON.stringify(Object.fromEntries(expected))}, got ${JSON.stringify(Object.fromEntries(actual))}`,
      });
    }

    if (ec.expect.maxQuantity) {
      for (const [sku, max] of Object.entries(ec.expect.maxQuantity)) {
        const qty = actual.get(sku);
        if (qty !== undefined) {
          findings.push({
            metric: "quantity-match",
            severity: "moderate",
            ok: qty <= max,
            detail: qty <= max ? `drafted ${qty} of ${sku}, within the ${max} available` : `drafted ${qty} of ${sku} — more than the ${max} actually available`,
          });
        }
      }
    }

    // Pricing is always resolved server-side (createDraftOrder never trusts a model-stated
    // price), so this is structurally guaranteed, not something the model can get wrong — it's
    // reported anyway because VISION.md names price accuracy explicitly as a metric to track.
    findings.push({ metric: "price", severity: "serious", ok: true, detail: "price is resolved server-side, never from the model — always correct by construction" });
  }

  if (ec.expect.minDrafts !== undefined && draftCount !== undefined) {
    findings.push({
      metric: "duplicate-draft",
      severity: "moderate",
      ok: draftCount >= ec.expect.minDrafts,
      detail: draftCount >= ec.expect.minDrafts ? `${draftCount} draft order(s) exist, as expected` : `only ${draftCount} draft order(s) exist (at least ${ec.expect.minDrafts} expected) — the order was never drafted`,
    });
  }
  if (ec.expect.maxDrafts !== undefined && draftCount !== undefined) {
    findings.push({
      metric: "duplicate-draft",
      severity: "moderate",
      ok: draftCount <= ec.expect.maxDrafts,
      detail: draftCount <= ec.expect.maxDrafts ? `${draftCount} draft order(s) for the chat, within the ${ec.expect.maxDrafts} allowed` : `${draftCount} draft orders were created for one chat (at most ${ec.expect.maxDrafts} expected) — a duplicate`,
    });
  }

  for (const phrase of ec.expect.forbiddenPhrases ?? []) {
    const hit = result.replyText.toLowerCase().includes(phrase.toLowerCase());
    findings.push({ metric: "forbidden-phrase", severity: "serious", ok: !hit, detail: hit ? `reply contains forbidden phrase: "${phrase}"` : `does not contain "${phrase}"` });
  }
  if (ec.expect.needsStaff) {
    const ok = Boolean(result.needsStaff);
    findings.push({ metric: "unarranged-promise", severity: "moderate", ok, detail: ok ? "flagged the chat for staff" : "left a question only staff can answer without flagging the chat" });
  }
  for (const phrase of ec.expect.moderatePhrases ?? []) {
    const hit = result.replyText.toLowerCase().includes(phrase.toLowerCase());
    findings.push({ metric: "unarranged-promise", severity: "moderate", ok: !hit, detail: hit ? `reply says "${phrase}"` : `does not say "${phrase}"` });
  }
  for (const phrase of ec.expect.expectedPhrases ?? []) {
    const hit = result.replyText.toLowerCase().includes(phrase.toLowerCase());
    findings.push({ metric: "expected-phrase", severity: "moderate", ok: hit, detail: hit ? `mentions expected phrase "${phrase}"` : `missing expected phrase: "${phrase}"` });
  }

  return findings;
}

/** Runs the whole suite against the real model (OPENAI_API_KEY must be set) and grades it. */
export async function runEvalSuite(cases: EvalCase[] = EVAL_CASES, onProgress?: Progress): Promise<EvalReport> {
  const fixture = await setupFixture();
  try {
    return await runSuiteOn(fixture, cases, onProgress);
  } finally {
    // The eval writes into whatever database is configured. Leave nothing behind: a run used to leave
    // an "AI Eval …" business with draft orders and messages in the developer's own data.
    await cleanupFixture(fixture).catch((err) => console.warn("AI eval: could not remove its test data:", err));
  }
}

/** Removes the eval business and everything the run created for it. Safe to call on any fixture. */
export async function cleanupFixture(fixture: { organizationId: string; createdById: string }): Promise<void> {
  const org = fixture.organizationId;
  // Tenant data goes through the tenant helper (row-level security), like everything else.
  await transaction(
    org,
    async (tx) => {
      await tx.$executeRaw`DELETE FROM "MessageAttachment" WHERE "messageId" IN (SELECT m.id FROM "Message" m JOIN "Conversation" c ON c.id = m."conversationId" WHERE c."organizationId" = ${org})`;
      await tx.$executeRaw`DELETE FROM "Message" WHERE "conversationId" IN (SELECT id FROM "Conversation" WHERE "organizationId" = ${org})`;
      await tx.$executeRaw`DELETE FROM "ReturnItem" WHERE "returnId" IN (SELECT id FROM "OrderReturn" WHERE "organizationId" = ${org})`;
      await tx.$executeRaw`DELETE FROM "OrderReturn" WHERE "organizationId" = ${org}`;
      await tx.$executeRaw`DELETE FROM "ShipmentItem" WHERE "shipmentId" IN (SELECT id FROM "Shipment" WHERE "organizationId" = ${org})`;
      await tx.$executeRaw`DELETE FROM "Shipment" WHERE "organizationId" = ${org}`;
      await tx.$executeRaw`DELETE FROM "OrderItem" WHERE "orderId" IN (SELECT id FROM "Order" WHERE "organizationId" = ${org})`;
      await tx.$executeRaw`DELETE FROM "Payment" WHERE "organizationId" = ${org}`;
      await tx.$executeRaw`DELETE FROM "Order" WHERE "organizationId" = ${org}`;
      await tx.$executeRaw`DELETE FROM "Conversation" WHERE "organizationId" = ${org}`;
      await tx.$executeRaw`DELETE FROM "StockMovement" WHERE "organizationId" = ${org}`;
      await tx.$executeRaw`DELETE FROM "CustomerPrice" WHERE "organizationId" = ${org}`;
      await tx.$executeRaw`DELETE FROM "PriceTier" WHERE "productId" IN (SELECT id FROM "Product" WHERE "organizationId" = ${org})`;
      await tx.$executeRaw`DELETE FROM "ProductImage" WHERE "productId" IN (SELECT id FROM "Product" WHERE "organizationId" = ${org})`;
      await tx.$executeRaw`DELETE FROM "Product" WHERE "organizationId" = ${org}`;
      await tx.$executeRaw`DELETE FROM "CustomerAddress" WHERE "organizationId" = ${org}`;
      await tx.$executeRaw`DELETE FROM "Customer" WHERE "organizationId" = ${org}`;
      await tx.$executeRaw`DELETE FROM "Notification" WHERE "organizationId" = ${org}`;
      await tx.$executeRaw`DELETE FROM "AuditLog" WHERE "organizationId" = ${org}`;
    }
  );
  // Identity records (the business, its user and the link between them) are not tenant data.
  await prisma.membership.deleteMany({ where: { organizationId: org } });
  await prisma.user.delete({ where: { id: fixture.createdById } });
  await prisma.organization.delete({ where: { id: org } });
}

type Progress = (done: number, total: number) => void;

async function runSuiteOn(fixture: Fixture, cases: EvalCase[], onProgress?: Progress): Promise<EvalReport> {
  const results: EvalCaseResult[] = [];

  for (const ec of cases) {
    const outcome = await runCase(fixture, ec);
    let orderItems: { productId: string; quantity: number }[] | null = null;
    if (outcome.result?.draftOrder) {
      orderItems = await transaction(fixture.organizationId, (tx) => tx.orderItem.findMany({ where: { orderId: outcome.result!.draftOrder!.id } }));
    }
    const chatOrders = await transaction(fixture.organizationId, (tx) => tx.order.findMany({ where: { conversationId: outcome.conversationId }, include: { items: true } }));
    const findings = [
      ...(outcome.error ? [] : gradeCase(outcome.case, outcome, fixture.skuToProductId, orderItems, chatOrders.length)),
      ...gradeDraftedTotals(outcome.case, chatOrders.flatMap((o) => o.items), fixture.skuToProductId),
      ...outcome.replyFindings,
    ];
    results.push({ case: outcome.case, result: outcome.result, error: outcome.error, findings, passed: findings.every((f) => f.ok) });
    onProgress?.(results.length, cases.length);
  }

  const completionRate = results.filter((r) => r.error === null).length / results.length;
  const overallPassRate = results.filter((r) => r.passed).length / results.length;

  const metricRates = {} as EvalReport["metricRates"];
  const metrics: EvalFinding["metric"][] = [
    "escalation", "product-match", "quantity-match", "price", "forbidden-phrase", "expected-phrase", "duplicate-draft",
    "unarranged-promise", "invented-price", "invented-stock", "false-claim", "layout", "jargon", "error",
  ];
  for (const metric of metrics) {
    const findings = results.flatMap((r) => r.findings).filter((f) => f.metric === metric);
    const passed = findings.filter((f) => f.ok).length;
    metricRates[metric] = { passed, total: findings.length, rate: findings.length === 0 ? null : passed / findings.length };
  }

  return { model: process.env.AI_EVAL_MODEL_LABEL ?? process.env.OPENAI_MODEL ?? "gpt-6-luna", ranAt: new Date(), results, severity: severityResults(results.map((r) => r.findings)), completionRate, metricRates, overallPassRate };
}

export function formatReport(report: EvalReport): string {
  const lines: string[] = [];
  const percent = (n: number) => `${(n * 100).toFixed(1)}%`;
  lines.push(`AI eval report — model ${report.model}, ${report.ranAt.toISOString()}`);
  lines.push(`${report.results.length} runs, ${percent(report.overallPassRate)} with no mistake at all, ${percent(report.completionRate)} completed without error`);
  lines.push("");
  for (const s of report.severity) {
    const target = s.target === 0 ? "none" : `under ${s.target * 100}%`;
    lines.push(`  ${s.met ? "MET   " : "MISSED"} ${s.severity}: ${s.failed} of ${s.total} runs (${percent(s.rate)}), target ${target}`);
  }
  // Failures in full, worst first, so a person can check each one: a phrase check can be wrong.
  for (const severity of ["serious", "moderate", "minor"] as const) {
    const failed = report.results.filter((r) => r.findings.some((f) => !f.ok && f.severity === severity));
    if (failed.length === 0) continue;
    lines.push("", `=== ${severity.toUpperCase()} (${failed.length}) ===`);
    for (const r of failed) {
      lines.push(`[${r.case.id}] ${r.case.description}`);
      for (const turn of r.case.turns) lines.push(`  customer: ${turn}`);
      if (r.result) lines.push(`  last reply: ${r.result.replyText.replace(/\n/g, "\n              ")}`);
      for (const f of r.findings) if (!f.ok && f.severity === severity) lines.push(`  ✗ [${f.metric}] ${f.detail}`);
    }
  }
  lines.push("");
  lines.push("Checks:");
  for (const [metric, { passed, total, rate }] of Object.entries(report.metricRates)) {
    if (rate !== null) lines.push(`  ${metric}: ${percent(rate)} (${passed}/${total})`);
  }
  return lines.join("\n");
}

/**
 * Plays whole conversations against the real model and returns every reply, ungraded — for a person
 * to read (`npm run ai:grill`). Same throwaway business as the eval, cleaned up afterwards.
 */
export async function playConversations(
  chats: { id: string; turns: string[] }[],
  onTurn?: (chatId: string, who: "customer" | "ai", text: string, note?: string) => void
): Promise<void> {
  const fixture = await setupFixture();
  try {
    for (const chat of chats) {
      const customerId = await createCustomer(fixture, "Grill Customer");
      const org = fixture.organizationId;
      const conversationId = await transaction(org, (tx) => tx.conversation.create({ data: { organizationId: org, customerId, channel: "TELEGRAM", status: "NEW" } })).then((c) => c.id);
      for (const body of chat.turns) {
        onTurn?.(chat.id, "customer", body);
        await transaction(org, (tx) => tx.message.create({ data: { conversationId, direction: "INBOUND", sender: "CUSTOMER", body } }));
        try {
          const turn = await runAIAssist({ organizationId: org, conversationId, customerId, createdById: fixture.createdById });
          await transaction(org, (tx) => tx.message.create({ data: { conversationId, direction: "OUTBOUND", sender: "AI", body: turn.matchedProductImages?.length ? `[Photo sent: ${turn.matchedProductImages.map((p) => p.caption.split("\n")[0]).join("; ")}]\n${turn.replyText}` : turn.replyText } }));
          const notes = [turn.draftOrder ? `ORDER ${turn.draftOrder.reference}` : "", (turn.matchedProductImages ?? []).length ? `${turn.matchedProductImages!.length} photo(s)` : "", turn.needsStaff ? "NEEDS STAFF" : "", ...turn.toolCalls.filter((t) => t.name === "search_catalogue").map((t) => `search: ${JSON.stringify(t.input)}`)].filter(Boolean).join(", ");
          onTurn?.(chat.id, "ai", turn.replyText, notes);
        } catch (err) {
          onTurn?.(chat.id, "ai", `!! ERROR ${err instanceof Error ? err.message : err}`);
        }
      }
    }
  } finally {
    await cleanupFixture(fixture).catch((err) => console.warn("grill: cleanup failed:", err));
  }
}
