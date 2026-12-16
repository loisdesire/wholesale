import { ConversationChannel } from "@prisma/client";
import { tenantDb } from "@/lib/db";
import { imageResponseHeaders } from "@/lib/images";
import { getWebChatOrg, readVisitorId } from "@/lib/web-chat";

/**
 * Serves a message image attachment strictly to the Web Chat visitor whose signed cookie owns
 * that conversation. Never exposes attachments belonging to another visitor or another tenant.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ org: string; id: string }> }
) {
  const { org: orgParam, id } = await params;
  const org = await getWebChatOrg(orgParam);
  if (!org) {
    return new Response("Not found", { status: 404 });
  }
  const visitorId = await readVisitorId(org.id);
  if (!visitorId) {
    return new Response("Not authorized", { status: 401 });
  }

  const attachment = await tenantDb(org.id).messageAttachment.findFirst({
    where: {
      id,
      message: {
        conversation: {
          organizationId: org.id,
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
    headers: imageResponseHeaders(attachment.mimeType, attachment.sizeBytes),
  });
}
