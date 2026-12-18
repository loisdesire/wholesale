import type { Metadata } from "next";
import { getWebChatOrg, loadPublicCatalogue } from "@/lib/web-chat";
import { WebChatClient } from "./web-chat-client";
import { getStoreLook } from "@/lib/store-look";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ org: string }>;
}): Promise<Metadata> {
  const { org: orgId } = await params;
  const org = await getWebChatOrg(orgId);
  const title = org ? `Chat with ${org.name}` : "Store Chat";
  const description = org
    ? `Browse stock, check wholesale prices, and place an order with ${org.name}.`
    : "Order chat.";
  return {
    title: { absolute: title },
    description,
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary_large_image", title, description },
    robots: { index: false, follow: false },
  };
}

export default async function PublicWebChatPage({
  params,
}: {
  params: Promise<{ org: string }>;
}) {
  const { org: orgId } = await params;
  const org = await getWebChatOrg(orgId);

  if (!org) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center gap-3 px-4 py-10">
        <h1 className="page-title">We can’t find that store</h1>
        <p className="text-sm text-text-muted">
          The chat link may be incomplete. Ask the business to send it again.
        </p>
      </main>
    );
  }

  const look = await getStoreLook(org.id);
  const catalogue = await loadPublicCatalogue(org.id, look.heroProductIds);
  const storeKey = org.slug ?? org.id;

  return (
    <WebChatClient
      orgId={storeKey}
      businessName={org.name}
      catalogue={catalogue}
      look={{
        headline: look.headline,
        tagline: look.tagline,
        accent: look.accent,
        heroProductIds: look.heroProductIds,
        bannerSrc: look.bannerVersion ? `/api/chat/${storeKey}/banner?v=${look.bannerVersion}` : null,
      }}
    />
  );
}
