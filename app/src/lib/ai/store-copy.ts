import OpenAI from "openai";
import { prisma } from "@/lib/prisma";
import { tenantDb } from "@/lib/db";
import { HEADLINE_MAX, TAGLINE_MAX } from "@/lib/store-look";

const MODEL = process.env.OPENAI_MODEL || "gpt-6-luna";

/**
 * Suggests a store headline and line from the business's own catalogue. Only a suggestion: it
 * fills the form, and nothing is saved until the owner presses Save. No prices, numbers or claims
 * the business hasn't made (free delivery, "best", discounts) are allowed in it.
 */
export async function suggestStoreCopy(organizationId: string): Promise<{ headline: string; tagline: string } | { error: string }> {
  if (!process.env.OPENAI_API_KEY) return { error: "AI suggestions aren't set up yet." };

  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
  const products = await tenantDb(organizationId).product.findMany({
    where: { organizationId, active: true },
    select: { name: true },
    orderBy: { createdAt: "desc" },
    take: 40,
  });
  if (products.length === 0) return { error: "Add a few products first, so the suggestion fits what you sell." };
  const names = [...new Set(products.map((p) => p.name))].slice(0, 25);

  const prompt = `Write the top of a wholesale shop's online store.
Business: ${org?.name ?? "a wholesale shop"}
What they sell: ${names.join("; ")}

Reply in exactly two lines:
HEADLINE: under 45 characters, plain and confident, about what they sell. Not the business name.
LINE: under 90 characters, tells a buyer they can pick items or ask in chat.
Rules: no prices, numbers, discounts, delivery promises, "best", emojis, hashtags, quotes or dashes.`;

  try {
    const response = await new OpenAI().chat.completions.create({
      model: MODEL,
      reasoning_effort: "none",
      messages: [{ role: "user", content: prompt }],
    });
    const text = response.choices[0]?.message.content ?? "";
    const pick = (label: string) =>
      (new RegExp(`^\\s*${label}\\s*:\\s*(.+)$`, "im").exec(text)?.[1] ?? "")
        .replace(/["“”—–]/g, "")
        .replace(/\s+/g, " ")
        .trim();
    const headline = pick("HEADLINE").slice(0, HEADLINE_MAX);
    const tagline = pick("LINE").slice(0, TAGLINE_MAX);
    if (!headline || !tagline) return { error: "Couldn't get a suggestion. Try again." };
    return { headline, tagline };
  } catch (err) {
    console.warn("[Store copy] suggestion failed:", err);
    return { error: "Couldn't get a suggestion. Try again." };
  }
}
