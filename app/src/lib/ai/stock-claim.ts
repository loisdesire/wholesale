/**
 * Finds "N in stock" claims whose number is not a real stock figure. The model has been caught
 * echoing the customer's quantity as the stock ("5 are in stock" when there are 15), so the engine
 * checks every reply against the figures it was actually given before anything is sent.
 */
const IN_STOCK = /(?<!size\s)(?<![\d,])(\d[\d,]*)\s+(?:(?:pieces?|pairs?|units?)\s+)?(?:(?:are|is)\s+)?(?:currently\s+)?in stock/gi;
// "I don't have 500 in stock" is the AI refusing a figure, not claiming it.
const REFUSING = /(?:n['’]t|not|never|no)\s+(?:have|got|carry|enough)\s*$/i;

export function wrongStockClaims(reply: string, realStock: ReadonlySet<number>): string[] {
  const wrong: string[] = [];
  for (const m of reply.matchAll(IN_STOCK)) {
    const at = m.index ?? 0;
    if (REFUSING.test(reply.slice(Math.max(0, at - 25), at))) continue;
    if (!realStock.has(Number(m[1].replace(/,/g, "")))) wrong.push(m[0]);
  }
  return wrong;
}
