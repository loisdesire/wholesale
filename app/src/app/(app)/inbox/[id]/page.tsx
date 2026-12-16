import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { InboxThread } from "../inbox-thread";

export const metadata = { title: "Inbox" };

export default async function ConversationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const organizationId = session!.user.organizationId;

  const exists = await tenantDb(organizationId).conversation.findFirst({
    where: { id, organizationId },
    select: { id: true },
  });
  if (!exists) notFound();

  return (
    <InboxThread
      conversationId={id}
      organizationId={organizationId}
      currentUserId={session!.user.id}
      isOwner={session!.user.role === "OWNER"}
    />
  );
}
