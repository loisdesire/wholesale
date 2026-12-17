import Link from "next/link";
import { OrderStatus } from "@prisma/client";
import {
  ChevronRight,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Users,
  Wallet,
} from "lucide-react";
import { Avatar } from "@/components/avatar";
import { auth } from "@/lib/auth";
import { getCustomerBalances } from "@/lib/balances";
import { tenantDb } from "@/lib/db";
import { formatMoney, formatRelativeTime } from "@/lib/format";
import { phonesLookRelated } from "@/lib/phone";
import { CustomerSortSelect, ExportCustomersButton } from "./customer-directory-controls";
import "./customers.css";

const PAGE_SIZE = 50;
const COMMITTED_STATUSES = [
  OrderStatus.CONFIRMED,
  OrderStatus.PAID,
  OrderStatus.PARTIALLY_FULFILLED,
  OrderStatus.FULFILLED,
];

const FILTERS = [
  { value: undefined, label: "All customers" },
  { value: "repeat", label: "Repeat buyers" },
  { value: "owes", label: "Owes us" },
  { value: "owed", label: "We owe" },
  { value: "dupes", label: "Possible duplicates" },
] as const;

type FilterValue = (typeof FILTERS)[number]["value"];
type SortValue = "recent" | "value" | "name";

export const metadata = { title: "Customers" };

function findDuplicateIds(
  customers: { id: string; phoneKey: string; email: string | null; name: string | null }[]
): Set<string> {
  const dupeIds = new Set<string>();
  const byEmail = new Map<string, string[]>();
  const byName = new Map<string, string[]>();
  const byPhoneSuffix = new Map<string, { id: string; phoneKey: string }[]>();

  for (const c of customers) {
    if (c.email) {
      const key = c.email.trim().toLowerCase();
      const arr = byEmail.get(key) ?? [];
      arr.push(c.id);
      byEmail.set(key, arr);
    }
    if (c.name) {
      const key = c.name.trim().toLowerCase();
      if (key) {
        const arr = byName.get(key) ?? [];
        arr.push(c.id);
        byName.set(key, arr);
      }
    }
    if (c.phoneKey.length >= 9) {
      const suffix = c.phoneKey.slice(-9);
      const arr = byPhoneSuffix.get(suffix) ?? [];
      arr.push({ id: c.id, phoneKey: c.phoneKey });
      byPhoneSuffix.set(suffix, arr);
    }
  }

  for (const ids of byEmail.values()) {
    if (ids.length > 1) ids.forEach((id) => dupeIds.add(id));
  }
  for (const ids of byName.values()) {
    if (ids.length > 1) ids.forEach((id) => dupeIds.add(id));
  }
  for (const group of byPhoneSuffix.values()) {
    if (group.length > 1) {
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          if (phonesLookRelated(group[i].phoneKey, group[j].phoneKey)) {
            dupeIds.add(group[i].id);
            dupeIds.add(group[j].id);
          }
        }
      }
    }
  }
  return dupeIds;
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filter?: string; sort?: string; page?: string }>;
}) {
  const params = await searchParams;
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const db = tenantDb(organizationId);

  const q = params.q?.trim() || undefined;
  const filter: FilterValue =
    params.filter === "repeat" ||
    params.filter === "owes" ||
    params.filter === "owed" ||
    params.filter === "dupes"
      ? params.filter
      : undefined;
  const sort: SortValue =
    params.sort === "value" || params.sort === "name" ? params.sort : "recent";
  const page = Math.max(1, Number(params.page) || 1);

  const [balances, allCustomers, orderStats, conversationStats] = await Promise.all([
    getCustomerBalances(organizationId),
    db.customer.findMany({
      where: { organizationId, mergedIntoId: null },
      select: {
        id: true,
        name: true,
        phone: true,
        phoneKey: true,
        email: true,
        notes: true,
        createdAt: true,
        _count: { select: { orders: true, conversations: true } },
      },
    }),
    db.order.groupBy({
      by: ["customerId"],
      where: { organizationId, status: { in: COMMITTED_STATUSES } },
      _count: { _all: true },
      _sum: { totalCents: true },
      _max: { createdAt: true },
    }),
    db.conversation.groupBy({
      by: ["customerId"],
      where: { organizationId },
      _max: { lastMessageAt: true },
    }),
  ]);

  const orderMap = new Map(
    orderStats.map((r) => [
      r.customerId,
      {
        count: r._count._all,
        valueCents: r._sum.totalCents ?? 0,
        lastOrderAt: r._max.createdAt,
      },
    ])
  );
  const convMap = new Map(
    conversationStats.map((r) => [r.customerId, r._max.lastMessageAt])
  );
  const duplicateIds = findDuplicateIds(allCustomers);

  const enriched = allCustomers.map((c) => {
    const bal = balances.get(c.id);
    const dueCents = bal?.outstandingCents ?? 0;
    const refundCents = bal?.refundDueCents ?? 0;
    const ord = orderMap.get(c.id);
    const orderCount = ord?.count ?? 0;
    const orderValueCents = ord?.valueCents ?? 0;

    const lastOrderAt = ord?.lastOrderAt ?? null;
    const lastChatAt = convMap.get(c.id) ?? null;
    const lastActivity =
      lastOrderAt && lastChatAt
        ? lastOrderAt > lastChatAt
          ? lastOrderAt
          : lastChatAt
        : lastOrderAt ?? lastChatAt ?? c.createdAt;

    return {
      ...c,
      orderCount,
      orderValueCents,
      dueCents,
      refundCents,
      lastActivity,
      isDuplicate: duplicateIds.has(c.id),
    };
  });

  let totalDueCents = 0;
  let totalRefundCents = 0;
  let repeatBuyersCount = 0;
  for (const c of enriched) {
    totalDueCents += c.dueCents;
    totalRefundCents += c.refundCents;
    if (c.orderCount > 1) repeatBuyersCount++;
  }

  const qLower = q?.toLowerCase();
  const filtered = enriched.filter((c) => {
    if (qLower) {
      const hay = [c.name ?? "", c.phone, c.email ?? "", c.notes ?? ""]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    if (filter === "repeat") return c.orderCount > 1;
    if (filter === "owes") return c.dueCents > 0;
    if (filter === "owed") return c.refundCents > 0;
    if (filter === "dupes") return c.isDuplicate;
    return true;
  });

  filtered.sort((a, b) => {
    if (sort === "value") return b.orderValueCents - a.orderValueCents;
    if (sort === "name") return (a.name ?? a.phone).localeCompare(b.name ?? b.phone);
    return b.lastActivity.getTime() - a.lastActivity.getTime();
  });

  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const exportRows = filtered.map((c) => ({
    Customer: c.name ?? "Unnamed",
    Phone: c.phone,
    Email: c.email ?? "",
    Orders: c.orderCount,
    Value: c.orderValueCents / 100,
    Outstanding: c.dueCents / 100,
    Refunds: c.refundCents / 100,
  }));

  const link = (overrides: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({
      q,
      filter,
      sort: sort === "recent" ? undefined : sort,
      ...overrides,
    })) {
      if (value) next.set(key, value);
    }
    const qs = next.toString();
    return qs ? `/customers?${qs}` : "/customers";
  };

  return (
    <div className="crm">
      <div className="between heading">
        <div>
          <h1>Customers</h1>
        </div>
        <div className="tools">
          <ExportCustomersButton rows={exportRows} />
          <Link href="/customers/new" className="btn primary">
            <Plus />
            New customer
          </Link>
        </div>
      </div>

      <div className="crmMetrics card">
        <div>
          <span className="bubble b0">
            <Users size={20} />
          </span>
          <div>
            <small>Total customers</small>
            <b>{allCustomers.length}</b>
          </div>
        </div>
        <div>
          <span className="bubble b1">
            <ShoppingBag size={20} />
          </span>
          <div>
            <small>Repeat buyers</small>
            <b>{repeatBuyersCount}</b>
          </div>
        </div>
        <div>
          <span className="bubble b2">
            <Wallet size={20} />
          </span>
          <div>
            <small>Owed to you</small>
            <b>{formatMoney(totalDueCents)}</b>
          </div>
        </div>
        <div>
          <span className="bubble b3">
            <RotateCcw size={20} />
          </span>
          <div>
            <small>Refunds due</small>
            <b>{formatMoney(totalRefundCents)}</b>
          </div>
        </div>
      </div>

      <section className="card directory">
        <div className="between dirTools">
          <form action="/customers" className="find">
            {filter && <input type="hidden" name="filter" value={filter} />}
            {sort !== "recent" && <input type="hidden" name="sort" value={sort} />}
            <Search size={16} />
            <input
              name="q"
              type="search"
              defaultValue={q}
              aria-label="Search customers"
              placeholder="Search customers"
            />
          </form>
          <CustomerSortSelect sort={sort} q={q} filter={filter} />
        </div>
        <div className="between">
          <div className="segments" role="navigation" aria-label="Filter by balance">
            {FILTERS.map((f) => {
              const active = filter === f.value;
              return (
                <Link
                  key={f.label}
                  href={link({ filter: f.value, page: undefined })}
                  aria-current={active ? "true" : undefined}
                >
                  {f.label}
                </Link>
              );
            })}
          </div>
        </div>

        <div className="buyerRow buyerLabels">
          <span>Customer</span>
          <span>Tier</span>
          <span>Orders</span>
          <span>Order value</span>
          <span>Balance</span>
          <span>Last activity</span>
        </div>

        {paged.map((c) => {
          const tier =
            c.orderCount > 1
              ? { label: "Repeat", cls: "Wholesale" }
              : c.orderCount === 1
                ? { label: "Buyer", cls: "Boutique" }
                : { label: "New", cls: "" };
          return (
            <Link key={c.id} href={`/customers/${c.id}`} className="buyerRow">
              <span className="crmPerson">
                <Avatar name={c.name ?? c.phone} />
                <span>
                  <b>{c.name ?? "Unnamed"}</b>
                  <small>{contactLine(c.phone)}</small>
                </span>
              </span>
              <span className={`crmTag ${tier.cls}`}>{tier.label}</span>
              <span>{c.orderCount}</span>
              <b>{formatMoney(c.orderValueCents)}</b>
              <span>
                {c.dueCents > 0 && (
                  <small className="owed">{formatMoney(c.dueCents)} due</small>
                )}
                {c.dueCents === 0 && c.refundCents > 0 && (
                  <small className="owed">{formatMoney(c.refundCents)} refund</small>
                )}
                {c.dueCents === 0 && c.refundCents === 0 && <small>Settled</small>}
              </span>
              <small>{formatRelativeTime(c.lastActivity)}</small>
              <ChevronRight size={15} />
            </Link>
          );
        })}

        {paged.length === 0 && (
          <p className="empty">
            {q || filter ? "No customers match your filters." : "No customers yet."}
          </p>
        )}
      </section>

      {totalPages > 1 && (
        <nav aria-label="Pagination" className="crmPagination">
          {page > 1 ? (
            <Link href={link({ page: String(page - 1) })} className="link">
              Previous
            </Link>
          ) : (
            <span />
          )}
          <small>
            Page {page} of {totalPages}
          </small>
          {page < totalPages ? (
            <Link href={link({ page: String(page + 1) })} className="link">
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}

/** Web and Telegram visitors have an internal id, not a phone number; name the channel instead. */
function contactLine(phone: string) {
  if (phone.startsWith("web_")) return "Web chat";
  if (phone.startsWith("tg_")) return "Telegram";
  return phone;
}
