/**
 * Sizes and colours. Products that share a name are one item in different options
 * (each keeps its own SKU and stock). An option is only worth showing when the item
 * actually comes in more than one, so a lone product never carries "Black, M" text.
 */

export function nameKey(name: string) {
  return name.trim().toLowerCase();
}

/** "M, Black" from {"size":"M","colour":"Black"}; null when there is nothing to say. */
export function optionText(attrs: unknown): string | null {
  if (!attrs || typeof attrs !== "object") return null;
  const values = Object.values(attrs as Record<string, unknown>)
    .filter((v): v is string => typeof v === "string" && v.trim() !== "")
    .map((v) => v.trim());
  return values.length ? values.join(", ") : null;
}

/** Names that more than one product uses, i.e. items that come in options. */
export function groupedNames(products: { name: string }[]): Set<string> {
  const seen = new Set<string>();
  const grouped = new Set<string>();
  for (const p of products) {
    const k = nameKey(p.name);
    if (seen.has(k)) grouped.add(k);
    seen.add(k);
  }
  return grouped;
}

/** "Plum Gown (M, Black)" or just "Plum Gown". */
export function withOption(name: string, option: string | null | undefined) {
  return option ? `${name} (${option})` : name;
}

const SIZE_ORDER = ["xxs", "xs", "s", "m", "l", "xl", "xxl", "2xl", "xxxl", "3xl", "4xl", "5xl"];

/**
 * Option values in the order a buyer expects: S, M, L, XL (not the order they were
 * added), numbers low to high, anything else as entered.
 */
export function sortOptionValues(values: string[]): string[] {
  const rank = (v: string) => {
    const t = v.trim().toLowerCase();
    const i = SIZE_ORDER.indexOf(t);
    if (i >= 0) return i;
    const n = parseFloat(t);
    return Number.isFinite(n) ? 1000 + n : Infinity;
  };
  return values
    .map((v, i) => ({ v, i, r: rank(v) }))
    .sort((a, b) => (a.r === b.r ? a.i - b.i : a.r - b.r))
    .map((x) => x.v);
}
