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
