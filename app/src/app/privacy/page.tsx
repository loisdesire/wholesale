import Link from "next/link";
import { BRAND_NAME } from "@/lib/brand";

export const metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-paper px-5 py-12 text-ink">
      <div className="mx-auto max-w-3xl rounded-2xl border border-line bg-surface p-8 shadow-card">
        <Link href="/" className="text-sm font-medium text-accent hover:underline">
          ← Back to {BRAND_NAME}
        </Link>
        <h1 className="mt-4 font-display text-3xl font-bold tracking-tight">Privacy Policy</h1>
        <p className="mt-2 text-sm text-text-muted">Last updated: December 2026</p>

        <div className="mt-6 flex flex-col gap-5 text-sm leading-relaxed text-text-muted">
          <section>
            <h2 className="font-semibold text-ink">1. Information We Collect</h2>
            <p className="mt-1">
              {BRAND_NAME} stores only the business catalog, customer contact details, order records, and chat messages
              needed to process wholesale inquiries and fulfill orders on your behalf.
            </p>
          </section>
          <section>
            <h2 className="font-semibold text-ink">2. How Messages &amp; Photos Are Processed</h2>
            <p className="mt-1">
              Customer messages, voice notes, and product photos sent via Web Chat, Telegram, or WhatsApp are processed
              solely to match against your live inventory catalog, quote accurate pricing, and create draft orders for
              staff review.
            </p>
          </section>
          <section>
            <h2 className="font-semibold text-ink">3. Tenant Isolation &amp; Data Security</h2>
            <p className="mt-1">
              Every organization&apos;s catalog, customer list, and conversations are strictly isolated using database-level
              row security. We do not sell customer data or share your wholesale pricing across merchants.
            </p>
          </section>
          <section>
            <h2 className="font-semibold text-ink">4. Contact</h2>
            <p className="mt-1">
              For data deletion or privacy questions, contact your store administrator or platform support.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
