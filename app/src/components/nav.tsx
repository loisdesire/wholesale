"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  ChartNoAxesCombined,
  ChevronsUpDown,
  CreditCard,
  Ellipsis,
  House,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  LogOut,
  MessagesSquare,
  Package,
  PanelLeft,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { signOutAction, switchOrganizationAction } from "@/app/(app)/actions";
import { Avatar } from "@/components/avatar";
import { LogoMark } from "@/components/logo";

// The collapsed sidebar is remembered per browser. Storage can be blocked, so every access is guarded.
const RAIL_KEY = "dx-sidebar-rail";
const RAIL_EVENT = "dx-sidebar-rail";
function readRail(): boolean {
  try {
    return localStorage.getItem(RAIL_KEY) === "1";
  } catch {
    return false;
  }
}
function writeRail(on: boolean) {
  try {
    localStorage.setItem(RAIL_KEY, on ? "1" : "0");
  } catch {
    // Not remembered, still applied below.
  }
  window.dispatchEvent(new Event(RAIL_EVENT));
}
let railFallback = false;
function subscribeRail(onChange: () => void) {
  window.addEventListener(RAIL_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(RAIL_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  ownerOnly?: boolean;
  platformAdminOnly?: boolean;
};

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Workspace",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/inbox", label: "Inbox", icon: MessagesSquare },
      { href: "/orders", label: "Orders", icon: ShoppingBag },
      { href: "/catalogue", label: "Catalogue", icon: Package },
      { href: "/customers", label: "Customers", icon: Users },
    ],
  },
  {
    label: "Insights",
    items: [
      { href: "/operations", label: "Operations", icon: Layers },
      { href: "/reports", label: "Reports", icon: ChartNoAxesCombined },
    ],
  },
  {
    label: "Manage",
    items: [
      { href: "/operations/settings", label: "Settings", icon: Settings, ownerOnly: true },
      { href: "/billing", label: "Billing", icon: CreditCard, ownerOnly: true },
      { href: "/admin", label: "Platform Admin", icon: ShieldCheck, platformAdminOnly: true },
    ],
  },
];

const PAGE_TITLES: { prefix: string; title: string }[] = [
  { prefix: "/dashboard", title: "Dashboard" },
  { prefix: "/inbox", title: "Inbox" },
  { prefix: "/orders", title: "Orders" },
  { prefix: "/catalogue", title: "Catalogue" },
  { prefix: "/customers", title: "Customers" },
  { prefix: "/operations/settings", title: "Settings" },
  { prefix: "/operations", title: "Operations" },
  { prefix: "/reports", title: "Reports" },
  { prefix: "/billing", title: "Billing" },
  { prefix: "/notifications", title: "Notifications" },
  { prefix: "/returns", title: "Returns" },
  { prefix: "/search", title: "Search" },
  { prefix: "/admin", title: "Platform Admin" },
];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

function getPageTitle(pathname: string) {
  const match = PAGE_TITLES.find((p) => pathname === p.prefix || pathname.startsWith(p.prefix + "/"));
  return match?.title ?? "Dispatch";
}

export function Nav({
  orgName,
  userName,
  userRole,
  organizations,
  activeOrganizationId,
  unreadNotifications,
  inboxAttentionCount = 0,
  isPlatformAdmin,
  children,
}: {
  orgName: string;
  userName: string;
  userRole: string;
  organizations: { id: string; name: string; role: string }[];
  activeOrganizationId: string;
  unreadNotifications: number;
  inboxAttentionCount?: number;
  isPlatformAdmin: boolean;
  children?: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  // Computer only: the sidebar shrinks to its icons. Phones and tablets use the drawer instead.
  const rail = useSyncExternalStore(subscribeRail, () => readRail() || railFallback, () => false);
  function toggleRail() {
    railFallback = !rail;
    writeRail(!rail);
  }
  const [modal, setModal] = useState<"search" | "help" | "more" | null>(null);
  const [showWorkspaces, setShowWorkspaces] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [openForPathname, setOpenForPathname] = useState(pathname);

  if (pathname !== openForPathname) {
    setOpenForPathname(pathname);
    setMenu(false);
    setModal(null);
    setPendingHref(null);
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setModal(null);
        setMenu(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setModal("search");
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const visible = (item: NavItem) =>
    (!item.ownerOnly || userRole === "OWNER") && (!item.platformAdminOnly || isPlatformAdmin);

  const pageTitle = getPageTitle(pathname);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = q.trim();
    setModal(null);
    setQ("");
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
  }

  return (
    <div className={"shell" + (menu ? " toggle" : "") + (rail ? " rail" : "")}>
      {menu && <div className="scrim" onClick={() => setMenu(false)} aria-hidden="true" />}

      <aside>
        <Link href="/dashboard" className="brand">
          <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
            <path
              fill="var(--blue)"
              d="M2 9Q2 3 8 3H26Q32 3 32 9V22Q32 28 26 28H14L7 33V28Q2 27 2 22Z"
            />
            <path
              stroke="#deff5c"
              strokeWidth="3.4"
              d="m10 15 5 5 9-10"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Dispatch
        </Link>
        <button
          type="button"
          className="railToggle"
          aria-label={rail ? "Expand sidebar" : "Collapse sidebar"}
          title={rail ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!rail}
          onClick={toggleRail}
        >
          <PanelLeft />
        </button>

        <div className="workspace">
          <span>
            <Store size={18} />
          </span>
          <strong>
            {orgName}
            <small>{userRole === "OWNER" ? "Owner workspace" : "Staff workspace"}</small>
          </strong>
          <ChevronsUpDown size={16} aria-hidden="true" />
          {organizations.length > 1 && (
            <form action={(formData) => switchOrganizationAction(String(formData.get("organizationId")))}>
              <label htmlFor="organization-switch" className="sr-only">
                Switch organization
              </label>
              <select
                id="organization-switch"
                name="organizationId"
                defaultValue={activeOrganizationId}
                onChange={(e) => e.currentTarget.form?.requestSubmit()}
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  opacity: 0,
                  cursor: "pointer",
                }}
              >
                {organizations.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.role === "OWNER" ? "Owner" : "Staff"})
                  </option>
                ))}
              </select>
            </form>
          )}
        </div>

        <nav aria-label="Sections">
          {NAV_GROUPS.map((group) => {
            const items = group.items.filter(visible);
            if (items.length === 0) return null;
            return (
              <React.Fragment key={group.label}>
                <h4>{group.label}</h4>
                {items.map((item) => {
                  const activeHref = pendingHref ?? pathname;
                  const active = isActive(activeHref, item.href);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch
                      onClick={() => setPendingHref(item.href)}
                      aria-current={active ? "page" : undefined}
                      className={active ? "active" : ""}
                      title={rail ? item.label : undefined}
                    >
                      <Icon />
                      {item.label}
                      {item.href === "/inbox" && inboxAttentionCount > 0 && <em>{inboxAttentionCount}</em>}
                    </Link>
                  );
                })}
              </React.Fragment>
            );
          })}
        </nav>

        <div className="bottom">
          {userRole === "OWNER" && (
            <Link href="/operations/settings?tab=integrations">
              <Link2 />
              Integrations
            </Link>
          )}
          <button type="button" onClick={() => setModal("help")}>
            <LifeBuoy />
            Help center
          </button>
          <div className="profile">
            <Avatar name={userName || "?"} />
            <strong style={{ minWidth: 0, flex: 1 }}>
              <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {userName || "Account"}
              </span>
              <small>{userRole === "OWNER" ? "Owner" : "Staff"}</small>
            </strong>
            <form action={signOutAction}>
              <button type="submit" aria-label="Sign out" title="Sign out">
                <LogOut size={16} />
              </button>
            </form>
          </div>
        </div>
      </aside>

      <main>
        <header>
          <button type="button" className="menuBtn" aria-label="Open menu" onClick={() => setMenu((m) => !m)}>
            <PanelLeft />
          </button>
          <Link href="/dashboard" className="mobileBrand">
            <LogoMark size={28} />
            Dispatch
          </Link>
          <b>{pageTitle}</b>
          <button type="button" className="search" onClick={() => setModal("search")}>
            <Search />
            Search anything... <kbd>⌘ K</kbd>
          </button>
          <Link href="/notifications" className="bell" aria-label="Notifications">
            <Bell />
            {unreadNotifications > 0 && <i />}
          </Link>
          <Link
            href={userRole === "OWNER" ? "/operations/settings" : "/notifications"}
            aria-label="Profile"
          >
            <Avatar name={userName || "?"} />
          </Link>
        </header>

        <article id="main" tabIndex={-1}>
          {children}
        </article>
      </main>

      <div className="phoneDock" role="navigation" aria-label="Mobile navigation">
        {[
          { href: "/dashboard", label: "Home", icon: House },
          { href: "/inbox", label: "Inbox", icon: MessagesSquare },
          { href: "/orders", label: "Orders", icon: ShoppingBag },
          { href: "/catalogue", label: "Catalogue", icon: Package },
        ].map(({ href, label, icon: Icon }) => {
          const activeHref = pendingHref ?? pathname;
          const active = isActive(activeHref, href);
          return (
            <Link
              key={href}
              href={href}
              prefetch
              onClick={() => setPendingHref(href)}
              aria-current={active ? "page" : undefined}
            >
              <span>
                <Icon />
                {href === "/inbox" && inboxAttentionCount > 0 && (
                  <b aria-label={`${inboxAttentionCount} waiting`}>{inboxAttentionCount}</b>
                )}
              </span>
              {label}
            </Link>
          );
        })}
        <button
          type="button"
          aria-haspopup="dialog"
          className={
            ["/dashboard", "/inbox", "/orders", "/catalogue"].some((p) => isActive(pendingHref ?? pathname, p))
              ? ""
              : "secondaryPage"
          }
          onClick={() => {
            setShowWorkspaces(false);
            setModal("more");
          }}
        >
          <span>
            <Ellipsis />
          </span>
          More
        </button>
      </div>

      {modal === "more" && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModal(null);
          }}
        >
          <section role="dialog" aria-modal="true" aria-label="More destinations" className="card modal">
            <div className="between">
              <h2>More</h2>
              <button type="button" aria-label="Close" onClick={() => setModal(null)}>
                <X />
              </button>
            </div>
            <div className="phoneMenu">
              <button
                type="button"
                className="mobileShop"
                onClick={() => setShowWorkspaces((v) => !v)}
              >
                <Store />
                <strong>
                  {orgName}
                  <small>{userRole === "OWNER" ? "Owner workspace" : "Staff workspace"}</small>
                </strong>
                {organizations.length > 1 && <ChevronsUpDown />}
              </button>

              {showWorkspaces && organizations.length > 1 && (
                <div className="mt-2 flex flex-col gap-1 rounded-[12px] border border-line bg-paper p-1.5">
                  {organizations.map((org) => (
                    <button
                      key={org.id}
                      type="button"
                      onClick={() => {
                        setModal(null);
                        void switchOrganizationAction(org.id);
                      }}
                      className={`flex w-full items-center justify-between rounded-[9px] px-3 py-2 text-left text-xs font-medium ${
                        org.id === activeOrganizationId
                          ? "bg-accent-soft text-accent"
                          : "text-ink hover:bg-surface"
                      }`}
                    >
                      <span className="truncate">{org.name}</span>
                      <small className="text-[13px] opacity-75">{org.role}</small>
                    </button>
                  ))}
                </div>
              )}

              <div className="menuTiles">
                {[
                  { href: "/customers", label: "Customers", icon: Users, show: true },
                  { href: "/operations", label: "Operations", icon: Layers, show: true },
                  { href: "/reports", label: "Reports", icon: ChartNoAxesCombined, show: true },
                  { href: "/returns", label: "Returns", icon: RotateCcw, show: true },
                  { href: "/notifications", label: "Notifications", icon: Bell, show: true },
                  { href: "/operations/settings", label: "Settings", icon: Settings, show: userRole === "OWNER" },
                  { href: "/billing", label: "Billing", icon: CreditCard, show: userRole === "OWNER" },
                  { href: "/admin", label: "Admin", icon: ShieldCheck, show: isPlatformAdmin },
                ]
                  .filter((t) => t.show)
                  .map(({ href, label, icon: Icon }) => (
                    <Link
                      key={href}
                      href={href}
                      aria-current={isActive(pathname, href) ? "page" : undefined}
                      onClick={() => setModal(null)}
                    >
                      <Icon />
                      {label}
                    </Link>
                  ))}
                <form action={signOutAction} className="contents">
                  <button type="submit">
                    <LogOut />
                    Sign out
                  </button>
                </form>
              </div>
            </div>
          </section>
        </div>
      )}

      {modal === "search" && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModal(null);
          }}
        >
          <section role="dialog" aria-modal="true" aria-label="Search" className="card modal">
            <div className="between">
              <h2>Search</h2>
              <button type="button" aria-label="Close" onClick={() => setModal(null)}>
                <X />
              </button>
            </div>
            <form onSubmit={handleSearchSubmit}>
              <input
                autoFocus
                placeholder="Search customers, products or orders"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              <button type="submit" className="btn primary">
                <Search size={16} />
                Search workspace
              </button>
            </form>
          </section>
        </div>
      )}

      {modal === "help" && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModal(null);
          }}
        >
          <section role="dialog" aria-modal="true" aria-label="Help center" className="card modal">
            <div className="between">
              <h2>Help center</h2>
              <button type="button" aria-label="Close" onClick={() => setModal(null)}>
                <X />
              </button>
            </div>
            <p>
              Press Ctrl or ⌘ + K anywhere to search.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
