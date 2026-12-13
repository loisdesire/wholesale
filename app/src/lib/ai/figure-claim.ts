import { currencySymbol } from "@/lib/locale";

/**
 * Finds prices, totals and order numbers in a reply that the model was never given. It is told to
 * copy them exactly, and this checks that it did before anything reaches the customer.
 */

const toNumber = (digits: string, suffix?: string) => Number(digits.replace(/,/g, "")) * (suffix?.toLowerCase() === "k" ? 1_000 : suffix?.toLowerCase() === "m" ? 1_000_000 : 1);

const NUMBER = /(\d[\d,]*(?:\.\d+)?)(?:\s?([km])\b)?/gi;
const REFERENCE = /\bORD-\d+\b/gi;

export function wrongFigures(reply: string, given: string[]): string[] {
  const text = given.join("\n");
  const numbers = new Set([...text.matchAll(NUMBER)].map((m) => toNumber(m[1], m[2])));
  const references = new Set((text.match(REFERENCE) ?? []).map((r) => r.toUpperCase()));
  const symbol = currencySymbol().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const amounts = new RegExp(`(?:${symbol}|NGN)\\s?(\\d[\\d,]*(?:\\.\\d+)?)(?:\\s?([km])\\b)?`, "gi");
  return [
    ...[...reply.matchAll(amounts)].filter((m) => !numbers.has(toNumber(m[1], m[2]))).map((m) => m[0]),
    ...(reply.match(REFERENCE) ?? []).filter((r) => !references.has(r.toUpperCase())),
  ];
}
