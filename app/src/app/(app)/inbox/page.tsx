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
      <>
        <div className="heading">
          <h1>Inbox</h1>
          <p>0 conversations need a reply</p>
        </div>
        <section className="card padded flex max-w-2xl flex-col gap-4">
          <div>
            <h2>Your inbox is ready for its first chat</h2>
            <p>
              Customer messages appear here as soon as a channel is connected.
            </p>
          </div>
          <ol className="flex flex-col gap-3 text-sm">
            <li className="flex items-start gap-3">
              <span
                className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-xs font-bold ${
                  whatsapp ? "bg-[#304fff] text-white" : "border border-[#e5e7ee] text-[#697184]"
                }`}
              >
                {whatsapp ? "✓" : "1"}
              </span>
              <span>
                <b>WhatsApp</b>:{" "}
                {whatsapp
                  ? "connected."
                  : "not connected yet. Add your WhatsApp Business details to the server settings, then message your number to test."}
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span
                className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-xs font-bold ${
                  telegram ? "bg-[#304fff] text-white" : "border border-[#e5e7ee] text-[#697184]"
                }`}
              >
                {telegram ? "✓" : "2"}
              </span>
              <span>
                <b>Telegram</b>:{" "}
                {telegram ? "connected." : "optional. Add a Telegram bot token to take orders there too."}
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-[#e5e7ee] text-xs font-bold text-[#697184]">
                3
              </span>
              <span>
                <Link href="/catalogue" className="link">
                  Add your products
                </Link>
                : the AI can only quote what is in your catalogue.
              </span>
            </li>
          </ol>
          <p>
            Want to try it before connecting a channel?{" "}
            <Link href="/orders/new" className="link">
              Create an order by hand
            </Link>
            .
          </p>
        </section>
      </>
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
