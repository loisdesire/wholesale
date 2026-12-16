import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";

export function hashMcpKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

export async function rotateStoreMcpKey(organizationId: string): Promise<string> {
  const rawKey = `wh_mcp_${randomBytes(20).toString("hex")}`;
  const mcpKeyHash = hashMcpKey(rawKey);
  await prisma.organization.update({
    where: { id: organizationId },
    data: { mcpKeyHash },
  });
  return rawKey;
}

export async function authenticateMcpRequest(req: Request): Promise<{ id: string; name: string } | null> {
  const authHeader = req.headers.get("authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const mcpKeyHash = hashMcpKey(token);
  return prisma.organization.findFirst({
    where: { mcpKeyHash },
    select: { id: true, name: true },
  });
}
