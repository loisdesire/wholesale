import { ConversationChannel } from "@prisma/client";
import { tenantDb } from "@/lib/db";
import { readVisitorId } from "@/lib/web-chat";

/**
 * Serves a message image attachment strictly to the Web Chat visitor whose signed cookie owns
 * that conversation. Never exposes attachments belonging to another visitor or another tenant.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ org: string; id: string }> }
) {
  const { org: orgId, id } = await params;
  const visitorId = await readVisitorId(orgId);
  if (!visitorId) {
    return new Response("Not authorized", { status: 401 });
  }

  const attachment = await tenantDb(orgId).messageAttachment.findFirst({
    where: {
      id,
      message: {
        conversation: {
          organizationId: orgId,
          channel: ConversationChannel.WEB,
          customer: { phoneKey: visitorId },
        },
      },
    },
  });

  if (!attachment) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(new Uint8Array(attachment.data), {
    headers: {
      "Content-Type": attachment.mimeType,
      "Content-Length": String(attachment.sizeBytes),
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
