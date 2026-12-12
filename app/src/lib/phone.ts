import { COUNTRY_CALLING_CODE as CC } from "@/lib/locale";

/**
 * Canonical form of a phone number, used as the customer identity key.
 *
 * The same person shows up as "0803 123 4567" (typed by staff),
 * "+234 803 123 4567" (pasted) and "2348031234567" (what WhatsApp's webhook
 * sends). Comparing raw strings would split them into three customers, each
 * with its own orders, balance and conversations, so identity is the digits
 * after normalizing. A national format (leading 0) gets the business's country calling code
 * (NEXT_PUBLIC_COUNTRY_CALLING_CODE, default 234); numbers that already carry a country
 * code are kept as their digits. The SQL backfill in the
 * `customer_identity` migration mirrors these rules.
 */
export function phoneKeyOf(raw: string): string | null {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (/^0\d{9,11}$/.test(digits)) digits = `${CC}${digits.slice(1)}`; // 08031234567 -> national format
  else if (CC === "234" && /^[789]\d{9}$/.test(digits)) digits = `234${digits}`; // 8031234567 (Nigeria only)
  else if (digits.startsWith(CC + "0") && digits.length - CC.length >= 10 && digits.length - CC.length <= 12) digits = CC + digits.slice(CC.length + 1); // +234 (0)803 123 4567
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/** "+2348031234567" — how we store and show a number. */
export function displayPhone(key: string) {
  return `+${key}`;
}

/** Whether two keys plausibly belong to one line formatted differently (same last 9 digits). */
export function phonesLookRelated(a: string, b: string) {
  return a !== b && a.length >= 9 && b.length >= 9 && a.slice(-9) === b.slice(-9);
}
