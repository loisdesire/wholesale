import { tenantDb } from "@/lib/db";
import { imageResponseHeaders } from "@/lib/images";
import { getWebChatOrg } from "@/lib/web-chat";

/** The store's banner photo, public like the store itself. The URL carries a version, so it caches well. */
export async function GET(_req: Request, { params }: { params: Promise<{ org: string }> }) {
  const { org: orgParam } = await params;
  const org = await getWebChatOrg(orgParam);
  if (!org) return new Response("Not found", { status: 404 });

  const banner = await tenantDb(org.id).storeBanner.findUnique({ where: { organizationId: org.id } });
  if (!banner) return new Response("Not found", { status: 404 });

  return new Response(new Uint8Array(banner.data), {
    headers: {
      ...imageResponseHeaders(banner.mimeType, banner.sizeBytes),
      "Cache-Control": "public, max-age=86400",
    },
  });
}
