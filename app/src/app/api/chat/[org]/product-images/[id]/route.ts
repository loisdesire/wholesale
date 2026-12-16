import { tenantDb } from "@/lib/db";
import { imageResponseHeaders } from "@/lib/images";
import { getWebChatOrg } from "@/lib/web-chat";

/**
 * Serves an active product's photo to public Web Chat visitors — strictly scoped to
 * `organizationId` and `active: true` products via tenantDb.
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

  const image = await tenantDb(org.id).productImage.findFirst({
    where: {
      id,
      product: { organizationId: org.id, active: true },
    },
  });

  if (!image) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(new Uint8Array(image.data), {
    headers: {
      ...imageResponseHeaders(image.mimeType, image.sizeBytes),
      "Cache-Control": "public, max-age=3600",
    },
  });
}
