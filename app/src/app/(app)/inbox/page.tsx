import Link from "next/link";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { getChannelStatus } from "@/lib/channels";
import { InboxThread } from "./inbox-thread";

export const metadata = { title: "Inbox" };

export default async function InboxPage() {
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const db = tenantDb(organizationId);

  const latest = await db.conversation.findFirst({
    where: { organizationId },
    orderBy: { lastMessageAt: "desc" },
    select: { id: true },
  });

  if (!latest) {
    const { whatsapp, telegram } = await getChannelStatus(organizationId);
    return (
      <div className="flex flex-col gap-6">
        <header>
          <h1 className="page-title">Inbox</h1>
        </header>
        <section className="card flex max-w-2xl flex-col gap-4 p-5">
          <div>
            <h2 className="section-title">Your inbox is ready for its first chat</h2>
            <p className="mt-1 text-sm text-text-muted">
              Customer messages appear here as soon as a channel is connected.
            </p>
          </div>
          <ol className="flex flex-col gap-3 text-sm">
            <li className="flex items-start gap-3">
              <span
                className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-xs font-bold ${
                  whatsapp ? "bg-accent text-white" : "border border-line text-text-muted"
                }`}
              >
                {whatsapp ? "✓" : "1"}
              </span>
              <span>
                <span className="font-semibold">WhatsApp</span>:{" "}
                {whatsapp
                  ? "connected."
                  : "not connected yet. Add your WhatsApp Business details to the server settings, then message your number to test."}
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span
                className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-xs font-bold ${
                  telegram ? "bg-accent text-white" : "border border-line text-text-muted"
                }`}
              >
                {telegram ? "✓" : "2"}
              </span>
              <span>
                <span className="font-semibold">Telegram</span>:{" "}
                {telegram ? "connected." : "optional. Add a Telegram bot token to take orders there too."}
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-line text-xs font-bold text-text-muted">
                3
              </span>
              <span>
                <Link href="/catalogue" className="link font-semibold">
                  Add your products
                </Link>
                : the AI can only quote what is in your catalogue.
              </span>
            </li>
          </ol>
          <p className="text-sm text-text-muted">
            Want to try it before connecting a channel?{" "}
            <Link href="/orders/new" className="link">
              Create an order by hand
            </Link>
            .
          </p>
        </section>
      </div>
    );
  }

  return (
    <InboxThread
      conversationId={latest.id}
      organizationId={organizationId}
      currentUserId={session!.user.id}
      isOwner={session!.user.role === "OWNER"}
      hideOnMobile
    />
  );
}
