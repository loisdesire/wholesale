import { Suspense } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { tenantDb } from "@/lib/db";
import { unreadCount } from "@/lib/notifications";
import { Nav } from "@/components/nav";
import { TapFeedback } from "@/components/tap-feedback";
import { NavHistoryTracker } from "@/components/back-link";
import "./dispatch.css";
import "./mobile.css";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const session = await auth();
  if (!session) {
    redirect("/login");
  }

  const [memberships, unread, inboxAttentionCount] = await Promise.all([
    prisma.membership.findMany({
      where: { userId: session.user.id },
      include: { organization: true },
      orderBy: { createdAt: "asc" },
    }),
    unreadCount(session.user.organizationId, session.user.id),
    tenantDb(session.user.organizationId).conversation.count({
      where: {
        organizationId: session.user.organizationId,
        status: { in: ["AWAITING_STAFF", "NEW"] },
      },
    }),
  ]);
  const active = memberships.find((m) => m.organizationId === session.user.organizationId);

  return (
    <div className="dx">
      <Suspense fallback={null}>
        <TapFeedback />
      </Suspense>
      <NavHistoryTracker />
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <Nav
        orgName={active?.organization.name ?? "Wholesale"}
        userName={session.user.name ?? ""}
        userRole={session.user.role ?? "STAFF"}
        organizations={memberships.map((m) => ({
          id: m.organizationId,
          name: m.organization.name,
          role: m.role,
        }))}
        activeOrganizationId={session.user.organizationId ?? ""}
        unreadNotifications={unread}
        inboxAttentionCount={inboxAttentionCount}
        isPlatformAdmin={session.user.isPlatformAdmin ?? false}
      >
        {children}
      </Nav>
    </div>
  );
}
