import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { runProactiveOwnerBrief } from "@/lib/agents/owner-brief";

export async function POST(req: Request) {
  const session = await auth();
  if (session) {
    const result = await runProactiveOwnerBrief(session.user.organizationId);
    return NextResponse.json(result);
  }

  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const orgs = await prisma.organization.findMany({ select: { id: true } });
  const results = [];
  for (const org of orgs) {
    results.push({ organizationId: org.id, ...(await runProactiveOwnerBrief(org.id)) });
  }
  return NextResponse.json({ ran: results.length, results });
}
