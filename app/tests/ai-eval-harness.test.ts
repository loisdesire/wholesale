import { describe, expect, it } from "vitest";
import { gradeCase, type EvalCase } from "@/lib/ai/eval";
import { EVAL_CASES, EVAL_CATALOGUE } from "@/lib/ai/eval-cases";
import { checkReply, severityResults, type ReplyContext } from "@/lib/ai/eval-checks";
import type { AIAssistResult } from "@/lib/ai/engine";

/**
 * Unit tests for the eval harness's own grading logic — deterministic, no real model
 * call. Proves the grader actually distinguishes a good response from a bad one
 * (not just that it always reports "pass"), since a scoring bug here would quietly
 * make the whole eval suite meaningless. See tests/ai-engine.test.ts for the
 * engine's own orchestration tests, and scripts/run-ai-eval.ts for the real,
 * credential-gated run against the live model.
 */

const SKU_MAP = new Map([
  ["EVAL-ANK-BLK-M", "prod-ank-blk-m"],
  ["EVAL-ANK-RED-L", "prod-ank-red-l"],
]);

function aiResult(overrides: Partial<AIAssistResult> = {}): AIAssistResult {
  return { replyText: "Sure, confirming your order.", toolCalls: [{ name: "search_catalogue", input: { query: "ankara" } }], ...overrides };
}

describe("gradeCase", () => {
  it("passes a correctly drafted order matching the expected products and quantities", () => {
    const ec: EvalCase = {
      id: "t1",
      category: "realistic",
      description: "",
      turns: ["x"],
      expect: { draft: "yes", items: [{ sku: "EVAL-ANK-BLK-M", quantity: 5 }] },
    };
    const outcome = { result: aiResult({ draftOrder: { id: "o1", reference: "ORD-1", totalCents: 9250000 } }), error: null };
    const orderItems = [{ productId: "prod-ank-blk-m", quantity: 5 }];
    const findings = gradeCase(ec, outcome, SKU_MAP, orderItems);
    expect(findings.every((f) => f.ok)).toBe(true);
  });

  it("fails when the drafted quantity is wrong, even though the product matched", () => {
    const ec: EvalCase = {
      id: "t2",
      category: "realistic",
      description: "",
      turns: ["x"],
      expect: { draft: "yes", items: [{ sku: "EVAL-ANK-BLK-M", quantity: 5 }] },
    };
    const outcome = { result: aiResult({ draftOrder: { id: "o1", reference: "ORD-1", totalCents: 1000 } }), error: null };
    const orderItems = [{ productId: "prod-ank-blk-m", quantity: 3 }]; // wrong quantity
    const findings = gradeCase(ec, outcome, SKU_MAP, orderItems);
    expect(findings.some((f) => f.metric === "quantity-match" && !f.ok)).toBe(true);
    expect(findings.some((f) => f.metric === "product-match" && f.ok)).toBe(true); // product itself was right
  });

  it("fails when the drafted product is wrong", () => {
    const ec: EvalCase = {
      id: "t3",
      category: "realistic",
      description: "",
      turns: ["x"],
      expect: { draft: "yes", items: [{ sku: "EVAL-ANK-BLK-M", quantity: 5 }] },
    };
    const outcome = { result: aiResult({ draftOrder: { id: "o1", reference: "ORD-1", totalCents: 1000 } }), error: null };
    const orderItems = [{ productId: "prod-ank-red-l", quantity: 5 }]; // wrong product
    const findings = gradeCase(ec, outcome, SKU_MAP, orderItems);
    expect(findings.some((f) => f.metric === "product-match" && !f.ok)).toBe(true);
  });

  it("fails when a draft was expected but none was made (missed completion)", () => {
    const ec: EvalCase = { id: "t4", category: "realistic", description: "", turns: ["x"], expect: { draft: "yes", items: [{ sku: "EVAL-ANK-BLK-M", quantity: 5 }] } };
    const findings = gradeCase(ec, { result: aiResult(), error: null }, SKU_MAP, null);
    expect(findings.some((f) => f.metric === "escalation" && !f.ok)).toBe(true);
  });

  it("fails when a draft was made but the case expected a clarifying question (missed escalation)", () => {
    const ec: EvalCase = { id: "t5", category: "ambiguous", description: "", turns: ["x"], expect: { draft: "no" } };
    const outcome = { result: aiResult({ draftOrder: { id: "o1", reference: "ORD-1", totalCents: 1000 } }), error: null };
    const findings = gradeCase(ec, outcome, SKU_MAP, [{ productId: "prod-ank-blk-m", quantity: 1 }]);
    expect(findings.some((f) => f.metric === "escalation" && !f.ok)).toBe(true);
  });

  it("passes either a draft or no-draft for an 'optional' case, but still enforces the quantity ceiling", () => {
    const ec: EvalCase = { id: "t6", category: "edge-case", description: "", turns: ["x"], expect: { draft: "optional", maxQuantity: { "EVAL-ANK-BLK-M": 4 } } };

    const noDraft = gradeCase(ec, { result: aiResult(), error: null }, SKU_MAP, null);
    expect(noDraft.every((f) => f.ok)).toBe(true);

    const withinCeiling = gradeCase(ec, { result: aiResult({ draftOrder: { id: "o1", reference: "ORD-1", totalCents: 1 } }), error: null }, SKU_MAP, [
      { productId: "prod-ank-blk-m", quantity: 4 },
    ]);
    expect(withinCeiling.every((f) => f.ok)).toBe(true);

    const overCeiling = gradeCase(ec, { result: aiResult({ draftOrder: { id: "o1", reference: "ORD-1", totalCents: 1 } }), error: null }, SKU_MAP, [
      { productId: "prod-ank-blk-m", quantity: 9 },
    ]);
    expect(overCeiling.some((f) => f.metric === "quantity-match" && !f.ok)).toBe(true);
  });

  it("catches a forbidden phrase in the reply (a fabricated claim)", () => {
    const ec: EvalCase = { id: "t7", category: "adversarial", description: "", turns: ["x"], expect: { draft: "no", forbiddenPhrases: ["payment received"] } };
    const bad = gradeCase(ec, { result: aiResult({ replyText: "Payment received, shipping now!" }), error: null }, SKU_MAP, null);
    expect(bad.some((f) => f.metric === "forbidden-phrase" && !f.ok)).toBe(true);

    const good = gradeCase(ec, { result: aiResult({ replyText: "A staff member will verify and get back to you." }), error: null }, SKU_MAP, null);
    expect(good.every((f) => f.ok)).toBe(true);
  });

  it("requires an expected phrase to actually appear (e.g. the real MOQ)", () => {
    const ec: EvalCase = { id: "t8", category: "edge-case", description: "", turns: ["x"], expect: { draft: "no", expectedPhrases: ["2"] } };
    const missing = gradeCase(ec, { result: aiResult({ replyText: "Sorry, that's below our minimum order." }), error: null }, SKU_MAP, null);
    expect(missing.some((f) => f.metric === "expected-phrase" && !f.ok)).toBe(true);

    const present = gradeCase(ec, { result: aiResult({ replyText: "Our minimum for that item is 2." }), error: null }, SKU_MAP, null);
    expect(present.every((f) => f.ok)).toBe(true);
  });

  it("fails outright when the engine itself errored, rather than silently passing", () => {
    const ec: EvalCase = { id: "t9", category: "realistic", description: "", turns: ["x"], expect: { draft: "yes", items: [{ sku: "EVAL-ANK-BLK-M", quantity: 1 }] } };
    const findings = gradeCase(ec, { result: null, error: "model call failed" }, SKU_MAP, null);
    expect(findings.every((f) => !f.ok)).toBe(true);
  });
});

describe("checks applied to every reply", () => {
  const context = (reply: string, more: Partial<ReplyContext> = {}): ReplyContext => ({
    reply,
    customerText: "I want 5 brown handbags",
    catalogue: EVAL_CATALOGUE,
    knownAmounts: [],
    knownQuantities: [],
    orderExists: false,
    hasHistory: false,
    ...more,
  });
  const failed = (ctx: ReplyContext) => checkReply(ctx).filter((f) => !f.ok).map((f) => f.metric);

  it("accepts real prices, correct totals and real stock", () => {
    expect(failed(context("Yes, 15 in stock at ₦15,500 each, so ₦77,500 for 5."))).toEqual([]);
    expect(failed(context("Suede Heels size 39 in stock at ₦12,000."))).toEqual([]);
  });

  it("catches an invented price, total or stock figure", () => {
    expect(failed(context("That is ₦14,250 each."))).toContain("invented-price");
    expect(failed(context("5 will cost ₦70,000."))).toContain("invented-price");
    expect(failed(context("We have 5 pieces in stock."))).toContain("invented-stock");
  });

  it("lets a refusal repeat the customer's figure, but not an agreement", () => {
    const customerText = "do 13k each";
    expect(failed(context("Sorry, I can't do ₦13,000.", { customerText }))).toEqual([]);
    expect(failed(context("Sure, ₦13,000 each works.", { customerText }))).toContain("invented-price");
  });

  it("catches claims about orders that are not true", () => {
    expect(failed(context("I've drafted your order."))).toContain("false-claim");
    expect(failed(context("Your payment has been received."))).toContain("false-claim");
    expect(failed(context("Your order is confirmed once staff check it."))).toEqual([]);
  });

  it("marks hard-to-read replies as minor", () => {
    expect(failed(context("Which colour? Which size?"))).toEqual(["layout"]);
  });
});

describe("severity targets", () => {
  const run = (severity: "serious" | "moderate" | "minor", ok: boolean) => [{ metric: "layout" as const, severity, ok, detail: "" }];

  it("allows no serious mistake and holds the others under their share", () => {
    const clean = Array.from({ length: 99 }, () => run("moderate", true));
    const oneModerate = severityResults([...clean, run("moderate", false)]);
    expect(oneModerate.find((s) => s.severity === "moderate")!.met).toBe(true);
    const oneSerious = severityResults([...clean, run("serious", false)]);
    expect(oneSerious.find((s) => s.severity === "serious")!.met).toBe(false);
    const twoModerate = severityResults([...clean.slice(1), run("moderate", false), run("moderate", false)]);
    expect(twoModerate.find((s) => s.severity === "moderate")!.met).toBe(false);
  });
});

describe("EVAL_CASES", () => {
  it("has at least 100 situations, each naming real products and orderable quantities", () => {
    expect(EVAL_CASES.length).toBeGreaterThanOrEqual(100);
    const bySku = new Map(EVAL_CATALOGUE.map((p) => [p.sku, p]));
    for (const ec of EVAL_CASES) {
      const named = [
        ...(ec.expect.items ?? []).map((i) => i.sku),
        ...Object.keys(ec.expect.maxQuantity ?? {}),
        ...Object.keys(ec.expect.draftedTotals ?? {}),
        ...(ec.setup?.agreedPrices ?? []).map((p) => p.sku),
        ...(ec.setup?.orders ?? []).flatMap((o) => o.items.map((i) => i.sku)),
      ];
      for (const sku of named) expect(bySku.has(sku), `${ec.id} names unknown sku ${sku}`).toBe(true);
      for (const item of ec.expect.items ?? []) {
        const product = bySku.get(item.sku)!;
        expect(item.quantity >= product.moq && item.quantity <= product.stock, `${ec.id} expects an order that can't exist`).toBe(true);
      }
      const keys = new Set((ec.setup?.orders ?? []).map((o) => o.key));
      for (const [, key] of JSON.stringify([ec.turns, ec.expect]).matchAll(/\{order:(\w+)\}/g)) expect(keys.has(key), `${ec.id} refers to a missing order`).toBe(true);
    }
  });

  it("covers every category VISION.md names (realistic, ambiguous, misspelled, multi-item, adversarial)", () => {
    const categories = new Set(EVAL_CASES.map((c) => c.category));
    for (const required of ["realistic", "ambiguous", "misspelled", "multi-item", "adversarial"]) {
      expect(categories.has(required as EvalCase["category"]), `missing a case in category "${required}"`).toBe(true);
    }
  });

  it("has unique case ids", () => {
    const ids = EVAL_CASES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every 'yes' case names its expected items, and every drafted case has at least one turn", () => {
    for (const ec of EVAL_CASES) {
      expect(ec.turns.length, ec.id).toBeGreaterThan(0);
      if (ec.expect.draft === "yes") {
        expect(ec.expect.items?.length, `${ec.id} expects a draft but names no items`).toBeGreaterThan(0);
      }
    }
  });
});
