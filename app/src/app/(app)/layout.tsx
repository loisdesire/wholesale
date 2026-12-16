import Link from "next/link";
import { redirect } from "next/navigation";
import { Bell, Search } from "lucide-react";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { unreadCount } from "@/lib/notifications";
import { Nav } from "@/components/nav";
import { Avatar } from "@/components/avatar";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const session = await auth();
  if (!session) {
    redirect("/login");
  }

  const [memberships, unread] = await Promise.all([
    prisma.membership.findMany({
      where: { userId: session.user.id },
      include: { organization: true },
      orderBy: { createdAt: "asc" },
    }),
    unreadCount(session.user.organizationId, session.user.id),
  ]);
  const active = memberships.find((m) => m.organizationId === session.user.organizationId);
  const unreadLabel = unread > 99 ? "99+" : String(unread);

  return (
    <div className="flex min-h-screen flex-col bg-paper lg:flex-row">
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <Nav
        orgName={active?.organization.name ?? "Wholesale"}
        userName={session.user.name ?? ""}
        userRole={session.user.role ?? "STAFF"}
        organizations={memberships.map((m) => ({ id: m.organizationId, name: m.organization.name, role: m.role }))}
        activeOrganizationId={session.user.organizationId ?? ""}
        unreadNotifications={unread}
        isPlatformAdmin={session.user.isPlatformAdmin ?? false}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Desktop 72px top header bar matching Dispatch shell */}
        <header className="sticky top-0 z-10 hidden h-[72px] items-center justify-between border-b border-line bg-surface/95 px-6 backdrop-blur lg:flex">
          <Link
            href="/search"
            className="flex h-10 w-80 items-center gap-2.5 rounded-[9px] border border-line bg-paper/70 px-3 text-[13px] text-text-muted transition-colors hover:border-line-strong hover:text-ink"
          >
            <Search size={16} strokeWidth={1.8} />
            <span>Search buyers, orders, or SKUs...</span>
          </Link>

          <div className="flex items-center gap-3">
            <Link
              href="/notifications"
              aria-label="Notifications"
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-[9px] border border-line bg-surface text-text-muted transition-colors hover:border-line-strong hover:text-ink"
            >
              <Bell size={18} strokeWidth={1.8} />
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-white">
                  {unreadLabel}
                </span>
              )}
            </Link>

            <div className="flex items-center gap-2.5 rounded-[9px] border border-line bg-surface px-2.5 py-1.5">
              <Avatar name={session.user.name || "?"} size="sm" />
              <div className="leading-tight">
                <p className="text-[13px] font-semibold text-ink">{session.user.name}</p>
                <p className="text-[11px] text-text-muted">{active?.organization.name ?? "Workspace"}</p>
              </div>
            </div>
          </div>
        </header>

        <main id="main" tabIndex={-1} className="min-w-0 flex-1 overflow-x-hidden pb-24 pt-6 lg:pb-12 lg:pt-8">
          <div className="mx-auto w-[93.6%] max-w-[1340px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
