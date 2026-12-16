import Link from "next/link";
import { ReturnStatus } from "@prisma/client";
import {
  ArrowLeft,
  ChevronRight,
  RotateCcw,
  Truck,
  Wallet,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { formatDateTime, formatMoney } from "@/lib/format";
import { Avatar } from "@/components/avatar";
import {
  RefundStatusBadge,
  ReturnStatusBadge,
} from "@/components/status-badge";
import "@/components/dispatch/orders/orders.css";

const PAGE_SIZE = 40;
const FILTERS = [
  { value: undefined, label: "All" },
  { value: "REQUESTED", label: "Awaiting decision" },
  { value: "APPROVED", label: "Approved" },
  { value: "RECEIVED", label: "Received" },
  { value: "REJECTED", label: "Rejected" },
] as const;
const KIND_LABEL: Record<string, string> = {
  RETURN: "Return",
  CANCELLATION: "Cancelled after payment",
  UNSHIPPED: "Closed short",
};

export const metadata = { title: "Returns" };

/** Accepts only a plain YYYY-MM-DD; anything else is ignored rather than breaking the page. */
function parseDay(
  value: string | undefined,
  endOfDay = false,
): Date | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const d = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export default async function ReturnsPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    from?: string;
    to?: string;
    page?: string;
  }>;
}) {
  const params = await searchParams;
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const db = tenantDb(organizationId);

  const status = FILTERS.some((f) => f.value === params.status)
    ? (params.status as ReturnStatus)
    : undefined;
  const from = parseDay(params.from);
  const to = parseDay(params.to, true);
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);

  const where = {
    organizationId,
    ...(status ? { status } : {}),
    ...(from || to
      ? {
          createdAt: {
            ...(from ? { gte: from } : {}),
            ...(to ? { lte: to } : {}),
          },
        }
      : {}),
  };
  const [
    returns,
    totalCount,
    awaitingShipmentCount,
    openReturnsCount,
    refundsDueAgg,
  ] = await Promise.all([
    db.orderReturn.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        customer: { select: { name: true, phone: true } },
        order: { select: { id: true, reference: true } },
      },
    }),
    db.orderReturn.count({ where }),
    db.order.count({
      where: {
        organizationId,
        status: { in: ["PAID", "PARTIALLY_FULFILLED"] },
      },
    }),
    db.orderReturn.count({
      where: {
        organizationId,
        status: { in: ["REQUESTED", "APPROVED"] },
      },
    }),
    db.orderReturn.aggregate({
      where: { organizationId, refundStatus: "PENDING" },
      _sum: { refundCents: true },
    }),
  ]);
  const refundsDueCents = refundsDueAgg._sum.refundCents ?? 0;

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const link = (overrides: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({
      status,
      from: params.from,
      to: params.to,
      ...overrides,
    })) {
      if (value) next.set(key, value);
    }
    const qs = next.toString();
    return qs ? `/returns?${qs}` : "/returns";
  };

  return (
    <>
      <div className="mb-3">
        <Link href="/operations" className="orderBack">
          <ArrowLeft size={16} />
          Operations
        </Link>
      </div>
      <div className="heading between">
        <div>
          <h1>Returns &amp; refunds</h1>
          <p>
            Manage shipments and returns.
            {(from || to) && (
              <>
                {" "}
                · {params.from ?? "…"} to {params.to ?? "…"} ·{" "}
                <Link
                  href={link({
                    from: undefined,
                    to: undefined,
                    page: undefined,
                  })}
                  className="link"
                >
                  Show all dates
                </Link>
              </>
            )}
          </p>
        </div>
        <div className="tools">
          <Link href="/orders" className="btn">
            <Truck size={16} />
            Shipments
          </Link>
        </div>
      </div>

      <section className="card stats">
        <div>
          <span className="bubble b0">
            <Truck size={19} />
          </span>
          <div>
            <small>Awaiting shipment</small>
            <strong>{awaitingShipmentCount}</strong>
          </div>
        </div>
        <div>
          <span className="bubble b1">
            <RotateCcw size={19} />
          </span>
          <div>
            <small>Open returns</small>
            <strong>{openReturnsCount}</strong>
          </div>
        </div>
        <div>
          <span className="bubble b2">
            <Wallet size={19} />
          </span>
          <div>
            <small>Refunds due</small>
            <strong>{formatMoney(refundsDueCents)}</strong>
          </div>
        </div>
      </section>

      <section className="card records">
        <div className="between">
          <h2>
            Returns &amp; refunds
            <em>{totalCount}</em>
          </h2>
        </div>

        <nav aria-label="Filter by status" className="segments">
          {FILTERS.map((f) => {
            const active = status === f.value;
            return (
              <Link
                key={f.label}
                href={link({ status: f.value, page: undefined })}
                aria-current={active ? "true" : undefined}
              >
                {f.label}
              </Link>
            );
          })}
        </nav>

        <div className="record recordLabels">
          <span>Customer</span>
          <span>Return</span>
          <span>Status</span>
          <span>Amount</span>
        </div>

        {returns.length === 0 ? (
          <p className="empty">
            No returns
            {status || from || to ? " match these filters" : " yet"}.
          </p>
        ) : (
          returns.map((r) => (
            <Link
              key={r.id}
              href={`/orders/${r.order.id}`}
              className="record"
            >
              <span className="buyer">
                <Avatar name={r.customer.name ?? r.customer.phone} />
                <span>
                  <b>{r.customer.name ?? r.customer.phone}</b>
                  <small>{formatDateTime(r.createdAt)}</small>
                </span>
              </span>
              <span>
                {r.reference}
                <small>
                  {KIND_LABEL[r.kind] ?? r.kind} on {r.order.reference} ·{" "}
                  {r.reason}
                </small>
              </span>
              <span className="flex flex-wrap items-center gap-1.5">
                <ReturnStatusBadge status={r.status} />
                {r.refundStatus !== "NONE" && (
                  <RefundStatusBadge status={r.refundStatus} />
                )}
              </span>
              <b>{formatMoney(r.refundCents)}</b>
              <ChevronRight size={16} />
            </Link>
          ))
        )}
      </section>

      {totalPages > 1 && (
        <nav
          aria-label="Pagination"
          className="mt-4 flex items-center justify-between text-sm"
        >
          {page > 1 ? (
            <Link href={link({ page: String(page - 1) })} className="link">
              ← Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-xs text-[#697184]">
            Page {page} of {totalPages}
          </span>
          {page < totalPages ? (
            <Link href={link({ page: String(page + 1) })} className="link">
              Next →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
