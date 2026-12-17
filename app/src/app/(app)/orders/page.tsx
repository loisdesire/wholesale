import Link from "next/link";
import {
  Plus,
  ReceiptText,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { buildOrderWhere, parseOrderStatus } from "@/lib/search";
import { listOrganizationMembers } from "@/lib/membership";
import { formatMoney } from "@/lib/format";
import { CURRENCY } from "@/lib/locale";
import { ExportOrdersCsvButton } from "@/components/dispatch/orders/export-csv-button";
import { OrdersTable, type OrderRow } from "./orders-table";
import "@/components/dispatch/orders/orders.css";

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
  searchParams: Promise<{
    q?: string;
    status?: string;
    from?: string;
    to?: string;
    page?: string;
    assignee?: string;
  }>;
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
  const filtered = Boolean(
    filters.q ||
      filters.status ||
      filters.from ||
      filters.to ||
      filters.assignee,
  );

  const [orders, totalCount, members, statusGroups, confirmedOrders] =
    await Promise.all([
      db.order.findMany({
        where,
        include: {
          customer: true,
          items: {
            include: { product: { select: { name: true } } },
            orderBy: { id: "asc" },
          },
          payments: { select: { amountCents: true } },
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
      db.order.findMany({
        where: { organizationId, status: "CONFIRMED" },
        select: {
          totalCents: true,
          payments: { select: { amountCents: true } },
        },
      }),
    ]);

  const countByStatus = Object.fromEntries(
    statusGroups.map((g) => [g.status, g._count._all]),
  );
  const allCount = statusGroups.reduce((s, g) => s + g._count._all, 0);
  const allValueCents = statusGroups
    .filter((g) => g.status !== "CANCELLED" && g.status !== "DRAFT")
    .reduce((s, g) => s + (g._sum.totalCents ?? 0), 0);
  const awaitingPaymentCents = confirmedOrders.reduce((sum, o) => {
    const paid = o.payments.reduce((p, pay) => p + pay.amountCents, 0);
    return sum + Math.max(0, o.totalCents - paid);
  }, 0);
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
    for (const [key, value] of Object.entries(merged)) {
      if (value) next.set(key, value);
    }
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
    itemCount: o.items.length,
    status: o.status,
    createdAt: o.createdAt,
    totalCents: o.totalCents,
    currency: o.currency,
    assignedToName: o.assignedTo?.name ?? null,
  }));

  const csvRows: (string | number)[][] = [
    ["Customer", "Order", "Status", "Value", "Received", "Balance"],
    ...orders.map((o) => {
      const paidCents = o.payments.reduce((s, p) => s + p.amountCents, 0);
      const balanceCents =
        o.status === "CANCELLED" || o.status === "DRAFT"
          ? 0
          : Math.max(0, o.totalCents - paidCents);
      return [
        o.customer.name ?? o.customer.phone,
        `${o.reference}, ${o.items.reduce((s, i) => s + i.quantity, 0)} × ${o.items[0]?.product?.name ?? "items"}`,
        o.status,
        o.totalCents / 100,
        paidCents / 100,
        balanceCents / 100,
      ];
    }),
  ];

  const hasExtraFilters = Boolean(
    filters.from || filters.to || filters.assignee,
  );

  return (
    <>
      <div className="heading between">
        <div>
          <h1>Orders</h1>
        </div>
        <div className="tools">
          <ExportOrdersCsvButton rows={csvRows} />
          <Link href="/orders/new" className="btn primary">
            <Plus size={16} />
            New order
          </Link>
        </div>
      </div>

      <section className="card stats">
        <div>
          <span className="bubble b0">
            <ShoppingBag size={19} />
          </span>
          <div>
            <small>Total orders</small>
            <strong>{allCount}</strong>
          </div>
        </div>
        <div>
          <span className="bubble b1">
            <ReceiptText size={19} />
          </span>
          <div>
            <small>Order value</small>
            <strong>{formatMoney(allValueCents, currency)}</strong>
          </div>
        </div>
        <div>
          <span className="bubble b2">
            <Wallet size={19} />
          </span>
          <div>
            <small>Awaiting payment</small>
            <strong>{formatMoney(awaitingPaymentCents, currency)}</strong>
          </div>
        </div>
      </section>

      <section className="card records relative">
        {/* No "Orders" heading here: the page title and the chip counts already say it. */}
        <div className="between">
          <form action="/orders" className="tools">
            {filters.status && (
              <input type="hidden" name="status" value={filters.status} />
            )}
            <label className="find">
              <Search size={16} />
              <input
                name="q"
                type="search"
                defaultValue={filters.q}
                placeholder="Search orders"
                aria-label="Search orders by reference, customer, phone or product"
              />
            </label>
            <details className="lg:relative" open={hasExtraFilters}>
              <summary className="btn btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <SlidersHorizontal size={14} />
                Filters
              </summary>
              <div className="card absolute inset-x-4 z-20 mt-2 flex flex-col gap-3 p-3.5 shadow-[var(--shadow-pop)] lg:inset-x-auto lg:right-0 lg:w-80">
                <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
                  <label className="flex flex-col gap-1 text-xs text-[#697184]">
                    From
                    <input
                      name="from"
                      type="date"
                      defaultValue={filters.from}
                      className="input input-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-[#697184]">
                    To
                    <input
                      name="to"
                      type="date"
                      defaultValue={filters.to}
                      className="input input-sm"
                    />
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
                          className={`inline-flex min-h-9 items-center rounded-md px-2.5 text-xs font-medium ${
                            active
                              ? "bg-[#edf0ff] text-[#304fff]"
                              : "bg-[#f7f8fa] text-[#697184] hover:text-[#141927]"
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
                    <Link href="/orders" className="btn btn-sm">
                      Reset
                    </Link>
                  )}
                  <button type="submit" className="btn primary btn-sm">
                    Apply
                  </button>
                </div>
              </div>
            </details>
          </form>
        </div>

        <nav aria-label="Filter by status" className="segments">
          {STATUS_FILTERS.map((f) => {
            const active = filters.status === f.value;
            const count = f.value ? (countByStatus[f.value] ?? 0) : allCount;
            return (
              <Link
                key={f.label}
                href={link({ status: f.value, page: undefined })}
                aria-current={active ? "true" : undefined}
              >
                {f.label} <em>{count}</em>
              </Link>
            );
          })}
        </nav>

        {filtered && (
          <div className="px-6 pb-3 text-xs text-[#697184]">
            {totalCount} {totalCount === 1 ? "order matches" : "orders match"}{". "}
            <Link href="/orders" className="link">
              Clear filters
            </Link>
          </div>
        )}

        {orders.length === 0 && filtered ? (
          <p className="empty">No results. Try another search or filter.</p>
        ) : orders.length === 0 ? (
          <p className="empty">
            No orders yet.{" "}
            <Link href="/orders/new" className="link">
              Create the first one
            </Link>
            .
          </p>
        ) : (
          <OrdersTable
            orders={rows}
            members={members}
            canBulkAssign={isOwner}
          />
        )}
      </section>

      {totalPages > 1 && (
        <nav
          aria-label="Pagination"
          className="mt-4 flex items-center justify-between text-sm"
        >
          {page > 1 ? (
            <Link href={link({ page: String(page - 1) })} className="link">
              ← Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="text-xs text-[#697184]">
            Page {page} of {totalPages}
          </span>
          {page < totalPages ? (
            <Link href={link({ page: String(page + 1) })} className="link">
              Older →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
