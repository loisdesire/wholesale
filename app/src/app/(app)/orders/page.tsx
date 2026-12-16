import Link from "next/link";
import { Plus, Search, SlidersHorizontal } from "lucide-react";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { buildOrderWhere, parseOrderStatus } from "@/lib/search";
import { listOrganizationMembers } from "@/lib/membership";
import { formatMoney } from "@/lib/format";
import { CURRENCY } from "@/lib/locale";
import { OrdersTable, type OrderRow } from "./orders-table";

const PAGE_SIZE = 50;
const STATUS_FILTERS = [
  { value: undefined, label: "All" },
  { value: "DRAFT", label: "Draft" },
  { value: "CONFIRMED", label: "Confirmed" },
  { value: "PAID", label: "Paid" },
  { value: "PARTIALLY_FULFILLED", label: "Partly shipped" },
  { value: "FULFILLED", label: "Fulfilled" },
  { value: "CANCELLED", label: "Cancelled" },
] as const;

export const metadata = { title: "Orders" };

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; from?: string; to?: string; page?: string; assignee?: string }>;
}) {
  const params = await searchParams;
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const isOwner = session!.user.role === "OWNER";
  const db = tenantDb(organizationId);

  const filters = {
    q: params.q?.trim() || undefined,
    status: parseOrderStatus(params.status),
    from: params.from || undefined,
    to: params.to || undefined,
    assignee: params.assignee || undefined,
  };
  const where = buildOrderWhere(organizationId, filters);
  const page = Math.max(1, Number(params.page) || 1);
  const filtered = Boolean(filters.q || filters.status || filters.from || filters.to || filters.assignee);

  const [orders, totalCount, members, statusGroups] = await Promise.all([
    db.order.findMany({
      where,
      include: {
        customer: true,
        items: {
          include: { product: { select: { name: true } } },
          orderBy: { id: "asc" },
        },
        assignedTo: true,
        conversation: { select: { channel: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    db.order.count({ where }),
    listOrganizationMembers(organizationId),
    db.order.groupBy({
      by: ["status"],
      where: { organizationId },
      _count: { _all: true },
      _sum: { totalCents: true },
    }),
  ]);

  const countByStatus = Object.fromEntries(statusGroups.map((g) => [g.status, g._count._all]));
  const allCount = statusGroups.reduce((s, g) => s + g._count._all, 0);
  const allValueCents = statusGroups
    .filter((g) => g.status !== "CANCELLED")
    .reduce((s, g) => s + (g._sum.totalCents ?? 0), 0);
  const currency = orders[0]?.currency ?? CURRENCY;

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const link = (overrides: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    const merged = {
      q: filters.q,
      status: filters.status,
      from: filters.from,
      to: filters.to,
      assignee: filters.assignee,
      ...overrides,
    };
    for (const [key, value] of Object.entries(merged)) if (value) next.set(key, value);
    const qs = next.toString();
    return qs ? `/orders?${qs}` : "/orders";
  };

  const rows: OrderRow[] = orders.map((o) => ({
    id: o.id,
    reference: o.reference,
    customerName: o.customer.name,
    customerPhone: o.customer.phone,
    channel: o.conversation?.channel ?? null,
    units: o.items.reduce((sum, i) => sum + i.quantity, 0),
    firstItemName: o.items[0]?.product?.name ?? null,
    status: o.status,
    createdAt: o.createdAt,
    totalCents: o.totalCents,
    currency: o.currency,
    assignedToName: o.assignedTo?.name ?? null,
  }));

  const hasExtraFilters = Boolean(filters.from || filters.to || filters.assignee);

  return (
    <div className="flex flex-col gap-5">
      <header className="page-head">
        <div>
          <h1 className="page-title">Orders</h1>
          <p className="mt-1 text-sm text-text-muted font-tabular">
            {allCount} {allCount === 1 ? "order" : "orders"} · {formatMoney(allValueCents, currency)} total value
          </p>
        </div>
        <Link href="/orders/new" className="btn btn-primary">
          <Plus size={16} strokeWidth={2.4} />
          New order
        </Link>
      </header>

      {/* Single tidy toolbar matching Stitch Orders layout */}
      <form action="/orders" className="flex flex-col gap-3">
        {filters.status && <input type="hidden" name="status" value={filters.status} />}

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <nav
            aria-label="Filter by status"
            className="flex items-center gap-1 overflow-x-auto rounded-xl border border-line bg-paper p-1"
          >
            {STATUS_FILTERS.map((f) => {
              const active = filters.status === f.value;
              const count = f.value ? (countByStatus[f.value] ?? 0) : allCount;
              return (
                <Link
                  key={f.label}
                  href={link({ status: f.value, page: undefined })}
                  aria-current={active ? "true" : undefined}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "bg-surface text-ink shadow-2xs"
                      : "text-text-muted hover:text-ink"
                  }`}
                >
                  {f.label} <span className="ml-0.5 text-[11px] opacity-70">({count})</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-64 sm:flex-none">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
              />
              <input
                name="q"
                type="search"
                defaultValue={filters.q}
                placeholder="Search ref or buyer..."
                aria-label="Search orders by reference, customer, phone or product"
                className="input h-9 w-full pl-9 text-sm"
              />
            </div>

            <details className="relative" open={hasExtraFilters}>
              <summary className="btn btn-secondary btn-sm h-9 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <SlidersHorizontal size={14} />
                Filters
              </summary>
              <div className="mt-2 flex flex-col gap-3 rounded-xl border border-line bg-surface p-3.5 shadow-card lg:absolute lg:right-0 lg:z-20 lg:w-80">
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-xs text-text-muted">
                    From
                    <input name="from" type="date" defaultValue={filters.from} className="input input-sm" />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-text-muted">
                    To
                    <input name="to" type="date" defaultValue={filters.to} className="input input-sm" />
                  </label>
                </div>
                {members.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { value: undefined, label: "Anyone" },
                      { value: "none", label: "Unassigned" },
                      ...members.map((m) => ({ value: m.id, label: m.name })),
                    ].map((f) => {
                      const active = filters.assignee === f.value;
                      return (
                        <Link
                          key={f.label}
                          href={link({ assignee: f.value, page: undefined })}
                          className={`rounded-md px-2 py-1 text-xs font-medium ${
                            active ? "bg-accent-soft text-accent" : "bg-paper text-text-muted hover:text-ink"
                          }`}
                        >
                          {f.label}
                        </Link>
                      );
                    })}
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  {filtered && (
                    <Link href="/orders" className="btn btn-secondary btn-sm">
                      Reset
                    </Link>
                  )}
                  <button type="submit" className="btn btn-primary btn-sm">
                    Apply
                  </button>
                </div>
              </div>
            </details>
          </div>
        </div>

        {filtered && (
          <p className="text-xs text-text-muted">
            {totalCount} {totalCount === 1 ? "order matches" : "orders match"} ·{" "}
            <Link href="/orders" className="link">
              Clear filters
            </Link>
          </p>
        )}
      </form>

      {orders.length === 0 && filtered ? (
        <p className="empty">No orders match these filters.</p>
      ) : orders.length === 0 ? (
        <p className="empty">
          No orders yet.{" "}
          <Link href="/orders/new" className="link">
            Create the first one
          </Link>
          .
        </p>
      ) : (
        <OrdersTable orders={rows} members={members} canBulkAssign={isOwner} />
      )}

      {totalPages > 1 && (
        <nav aria-label="Pagination" className="flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={link({ page: String(page - 1) })} className="text-ink underline-offset-2 hover:underline">
              ← Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="text-xs text-text-muted">
            Page {page} of {totalPages}
          </span>
          {page < totalPages ? (
            <Link href={link({ page: String(page + 1) })} className="text-ink underline-offset-2 hover:underline">
              Older →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
