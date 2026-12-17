import Link from "next/link";
import { LogOut } from "lucide-react";
import { auth } from "@/lib/auth";
import { getSlaSettings } from "@/lib/sla-settings";
import { prisma } from "@/lib/prisma";
import { webChatUrl } from "@/lib/web-chat";
import { signOutAction } from "@/app/(app)/actions";
import "@/components/dispatch/preferences/preferences.css";
import { SettingsTabs } from "./settings-tabs";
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
        <div className="card padded">
          <p>Only an owner can change these.</p>
        </div>
      </>
    );
  }

  const [{ overrides, defaults }, org] = await Promise.all([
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
  ]);

  return (
    <>
      <div className="between heading">
        <div>
          <h1>Settings</h1>
        </div>
        <form action={signOutAction}>
          <button type="submit" className="btn">
            <LogOut size={18} />
            Sign out
          </button>
        </form>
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
      />
    </>
  );
}
