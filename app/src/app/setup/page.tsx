import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { tenantDb } from "@/lib/db";
import { Logo } from "@/components/logo";
import { webChatUrl } from "@/lib/web-chat";
import { PaymentStep, ProductsStep, ShareStep, ShopStep } from "./setup-steps";
import { getStoreLookSettings } from "@/lib/store-look";
import { StoreLookCard } from "@/app/(app)/operations/settings/store-look-card";
import "./setup.css";
import "@/components/dispatch/preferences/store-look.css";

export const metadata = { title: "Set up your shop" };

const STEPS = ["Your shop", "Get paid", "Add products", "Share your store"] as const;

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const session = await auth();
  if (!session) redirect("/login");
  if (session.user.role !== "OWNER") redirect("/dashboard");
  const orgId = session.user.organizationId;

  const { step: stepRaw } = await searchParams;
  const step = Math.min(4, Math.max(1, Number(stepRaw) || 1));

  const [org, products] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: orgId },
      select: { name: true, slug: true, paymentInstructions: true },
    }),
    tenantDb(orgId).product.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: "desc" },
      take: 12,
      select: { id: true, name: true, priceCents: true, images: { select: { id: true }, take: 1, orderBy: { position: "asc" } } },
    }),
  ]);
  if (!org) redirect("/dashboard");
  const look = step === 4 ? await getStoreLookSettings(orgId) : null;

  return (
    <div className="setupPage">
      <header className="setupTop">
        <Logo />
        <Link href="/dashboard" className="setupSkipAll">
          Skip setup
        </Link>
      </header>

      <main className="setupCard">
        <div className="setupProgress" aria-label={`Step ${step} of ${STEPS.length}`}>
          {STEPS.map((label, i) => (
            <span key={label} className={i + 1 <= step ? "on" : ""} />
          ))}
        </div>
        <small className="setupStepLabel">
          Step {step} of {STEPS.length}
        </small>

        {step === 1 && <ShopStep name={org.name} slug={org.slug ?? ""} />}
        {step === 2 && <PaymentStep paymentInstructions={org.paymentInstructions ?? ""} />}
        {step === 3 && (
          <ProductsStep
            products={products.map((p) => ({ id: p.id, name: p.name, priceCents: p.priceCents, imageId: p.images[0]?.id ?? null }))}
          />
        )}
        {step === 4 && look && (
          <ShareStep chatPath={webChatUrl(org.slug ?? orgId)}>
            <StoreLookCard initial={look} storeKey={org.slug ?? orgId} lite />
          </ShareStep>
        )}
      </main>
    </div>
  );
}
