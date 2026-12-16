import Link from "next/link";
import { BRAND_NAME } from "@/lib/brand";

export const metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-paper px-5 py-12 text-ink">
      <div className="mx-auto max-w-3xl rounded-2xl border border-line bg-surface p-8 shadow-card">
        <Link href="/" className="text-sm font-medium text-accent hover:underline">
          ← Back to {BRAND_NAME}
        </Link>
        <h1 className="mt-4 font-display text-3xl font-bold tracking-tight">Terms of Service</h1>
        <p className="mt-2 text-sm text-text-muted">Last updated: December 2026</p>

        <div className="mt-6 flex flex-col gap-5 text-sm leading-relaxed text-text-muted">
          <section>
            <h2 className="font-semibold text-ink">1. Platform Use</h2>
            <p className="mt-1">
              {BRAND_NAME} provides AI-assisted order intake, catalog lookup, and operations management tools for
              wholesale merchants. Merchants are responsible for the accuracy of their uploaded stock quantities,
              minimum order quantities, and pricing tiers.
            </p>
          </section>
          <section>
            <h2 className="font-semibold text-ink">2. Draft Orders &amp; Confirmation</h2>
            <p className="mt-1">
              AI-generated draft orders require merchant confirmation before stock commitment or dispatch unless the
              merchant explicitly enables automated confirmation rules.
            </p>
          </section>
          <section>
            <h2 className="font-semibold text-ink">3. Acceptable Use</h2>
            <p className="mt-1">
              You agree not to misuse public chat endpoints, upload malicious files, or attempt unauthorized access to
              other merchant workspaces.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
