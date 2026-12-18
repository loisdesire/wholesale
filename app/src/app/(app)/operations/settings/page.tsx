import Link from "next/link";
import { auth } from "@/lib/auth";
import { getSlaSettings } from "@/lib/sla-settings";
import { prisma } from "@/lib/prisma";
import { webChatUrl } from "@/lib/web-chat";
import "@/components/dispatch/preferences/preferences.css";
import "@/components/dispatch/preferences/store-look.css";
import "@/components/dispatch/orders/orders.css";
import { SettingsTabs } from "./settings-tabs";
import { TextSizeControl } from "@/components/dispatch/preferences/text-size-control";
import { getStoreLookSettings } from "@/lib/store-look";
import { storeProductOptions } from "@/lib/store-products";
import { isWhatsAppConfigured } from "@/lib/whatsapp";

export const metadata = { title: "Settings" };

export default async function OperationsSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ tab }, session] = await Promise.all([searchParams, auth()]);
  const organizationId = session!.user.organizationId;

  if (session!.user.role !== "OWNER") {
    return (
      <>
        <div className="between heading">
          <div>
            <h1>Settings</h1>
          </div>
          <Link href="/operations" className="btn">
            Back to Operations
          </Link>
        </div>
        <div className="card padded prefPanel" style={{ display: "grid", gap: 20 }}>
          <TextSizeControl />
          <p>Only an owner can change the other settings.</p>
        </div>
      </>
    );
  }

  const [{ overrides, defaults }, org, storeLook, storeProducts] = await Promise.all([
    getSlaSettings(organizationId),
    prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: {
        name: true,
        slug: true,
        notifyCustomerOnShip: true,
        aiAutoReply: true,
        paymentInstructions: true,
        mcpKeyHash: true,
        whatsappPhoneNumberId: true,
        telegramBotUsername: true,
      },
    }),
    getStoreLookSettings(organizationId),
    storeProductOptions(organizationId),
  ]);

  return (
    <>
      <div className="between heading">
        <div>
          <h1>Settings</h1>
        </div>
      </div>

      <SettingsTabs
        initialTab={tab}
        userName={session!.user.name ?? ""}
        userEmail={session!.user.email ?? ""}
        userRole={session!.user.role}
        orgName={org.name}
        chatPath={webChatUrl(org.slug ?? organizationId)}
        currentSlug={org.slug ?? ""}
        // Same test the inbox uses: a saved number alone does not mean messages can be sent.
        whatsappConnected={Boolean(org.whatsappPhoneNumberId) && isWhatsAppConfigured()}
        telegramBotUsername={org.telegramBotUsername}
        hasMcpKey={Boolean(org.mcpKeyHash)}
        notifyOnShip={org.notifyCustomerOnShip}
        aiAutoReply={org.aiAutoReply}
        paymentInstructions={org.paymentInstructions ?? ""}
        slaOverrides={overrides}
        slaDefaults={defaults}
        storeLook={storeLook}
        storeProducts={storeProducts}
        storeKey={org.slug ?? organizationId}
      />
    </>
  );
}
