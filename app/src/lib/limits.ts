/**
 * Upper limits on money and quantities, so a typo or a very large number is refused with a plain
 * message instead of crashing a page.
 *
 * Money is stored as whole kobo in `double precision` columns (exact for whole numbers up to
 * 9,007,199,254,740,991), with a database CHECK that refuses fractions and anything over 10^15.
 * These limits sit well inside that.
 */
export const MAX_PRICE_NAIRA = 1_000_000_000; // ₦1 billion for one unit
export const MAX_PRICE_CENTS = MAX_PRICE_NAIRA * 100;
export const MAX_QUANTITY = 1_000_000; // per order line, stock entry or minimum order
export const MAX_ORDER_TOTAL_CENTS = 100_000_000_000_000; // ₦1 trillion

export const PRICE_TOO_BIG = "Prices can't be more than ₦1,000,000,000. Check the number.";
export const QUANTITY_TOO_BIG = "Quantities can't be more than 1,000,000. Check the number.";
export const TOTAL_TOO_BIG = "That order comes to more than ₦1 trillion. Check the quantities and prices.";
