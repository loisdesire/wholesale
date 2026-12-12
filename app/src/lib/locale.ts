/**
 * Where the business operates: its currency and the country code used to read local phone
 * numbers. Set once per deployment with env vars; nothing else in the app assumes a country.
 * (NEXT_PUBLIC_ so the same values reach browser code.)
 *
 *   NEXT_PUBLIC_CURRENCY=NGN        any ISO 4217 code: GHS, KES, ZAR, USD, GBP, EUR, …
 *   NEXT_PUBLIC_COUNTRY_CALLING_CODE=234   digits only, no "+": 233, 254, 27, 1, 44, …
 */
export const CURRENCY = (process.env.NEXT_PUBLIC_CURRENCY ?? "NGN").trim().toUpperCase() || "NGN";
export const COUNTRY_CALLING_CODE = (process.env.NEXT_PUBLIC_COUNTRY_CALLING_CODE ?? "234").replace(/\D/g, "") || "234";

/** "₦", "GH₵", "$" … for the configured currency, or any other code. */
export function currencySymbol(currency: string = CURRENCY): string {
  try {
    return (
      new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "narrowSymbol" })
        .formatToParts(0)
        .find((p) => p.type === "currency")?.value ?? currency
    );
  } catch {
    return currency;
  }
}
