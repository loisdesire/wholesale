import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  MessageCircle,
  RotateCcw,
  ShoppingBag,
  SlidersHorizontal,
  UserRound,
} from "lucide-react";
import { SeverityBadge } from "@/components/status-badge";
import { Avatar } from "@/components/avatar";
import { auth } from "@/lib/auth";
import { getAttentionItems, getOperationalMetrics, getOutOfStockProducts } from "@/lib/operations";
import { dateInput, formatRangeLabel, parseRange } from "@/lib/reports";
import { listOrganizationMembers } from "@/lib/membership";
import { formatMoney } from "@/lib/format";
import { AssigneeControl } from "@/components/assignee-control";
import "@/components/dispatch/management/management.css";

export const metadata = { title: "Operations" };

const SEVERITY_GROUPS = [
  { key: "critical", label: "Critical" },
  { key: "warning", label: "Warning" },
  { key: "info", label: "Info" },
] as const;

const KIND_ICON = { order: ShoppingBag, return: RotateCcw, conversation: MessageCircle } as const;

export default async function OperationsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; sev?: string }>;
}) {
  const { from, to, sev } = await searchParams;
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const isOwner = session!.user.role === "OWNER";
  const range = parseRange(from, to);

  const [{ items: attention, truncated: attentionTruncated }, { metrics, workload }, outOfStock, members] =
    await Promise.all([
      getAttentionItems(organizationId),
      getOperationalMetrics(organizationId, range),
      getOutOfStockProducts(organizationId),
      listOrganizationMembers(organizationId),
    ]);

  const SEV_ORDER = { critical: 0, warning: 1, info: 2 } as Record<string, number>;
  const activeSev = SEVERITY_GROUPS.some((g) => g.key === sev) ? sev : undefined;
  const visibleAttention = attention
    .filter((item) => !activeSev || item.severity === activeSev)
    .sort((a, b) => (SEV_ORDER[a.severity] ?? 3) - (SEV_ORDER[b.severity] ?? 3));

  const rangeLink = (overrides: Record<string, string>) => {
    const next = new URLSearchParams({ from: dateInput(range.from), to: dateInput(range.to), ...overrides });
    return `/operations?${next.toString()}`;
  };

  return (
    <div className="admin">
      <div className="heading between opsHead">
        <h1>Operations</h1>
        <Link href="/reports" className="link">
          Reports
          <ArrowUpRight size={15} />
        </Link>
      </div>

      {outOfStock.length > 0 && (
        <section
          className="card padded"
          style={{ background: "#fff8eb", borderColor: "#f3d8a8", marginBottom: 22 }}
        >
          <b className="owed">
            {outOfStock.length} {outOfStock.length === 1 ? "product is" : "products are"} out of stock
          </b>
          <p style={{ marginTop: 4 }}>
            {outOfStock
              .slice(0, 8)
              .map((p) => `${p.name} (${p.sku})`)
              .join(", ")}
            {outOfStock.length > 8 ? `, and ${outOfStock.length - 8} more` : ""}
          </p>
          <Link href="/catalogue" className="link opsStockLink">
            Review the catalogue
            <ArrowRight size={14} />
          </Link>
        </section>
      )}

      <section id="attention" className="card padded workload">
        <div className="between">
          <h2>
            Needs attention
          </h2>
          {isOwner && (
            <Link href="/operations/settings" className="link">
              <SlidersHorizontal size={15} />
              Alert thresholds
            </Link>
          )}
        </div>

        {attentionTruncated && (
          <div className="seatInfo" style={{ marginTop: 14, background: "#fff3df" }}>
            <small className="owed">
              Some overdue items are hidden. Clear these to see more.
            </small>
          </div>
        )}

        {attention.length === 0 ? (
          <p className="empty">Nothing is overdue right now.</p>
        ) : (
          <>
            {/* Severity pills filter the list; All keeps the most urgent first. */}
            <div className="segments attnPills" role="navigation" aria-label="Filter by severity">
              {[{ key: undefined, label: "All", count: attention.length }, ...SEVERITY_GROUPS.map((g) => ({
                key: g.key as string | undefined,
                label: g.label,
                count: attention.filter((item) => item.severity === g.key).length,
              }))]
                .filter((pill) => pill.key === undefined || pill.count > 0)
                .map((pill) => {
                  const params = new URLSearchParams();
                  if (from) params.set("from", from);
                  if (to) params.set("to", to);
                  if (pill.key) params.set("sev", pill.key);
                  const qs = params.toString();
                  return (
                    <Link
                      key={pill.label}
                      href={`/operations${qs ? `?${qs}` : ""}#attention`}
                      scroll={false}
                      aria-current={activeSev === pill.key ? "true" : undefined}
                    >
                      {pill.label} <span>{pill.count}</span>
                    </Link>
                  );
                })}
            </div>
            <div className="attnList">
              {visibleAttention.map((item) => (
                <AttentionRow key={item.key} item={item}>
                  <AssigneeControl
                    kind={item.kind}
                    id={item.id}
                    currentAssigneeId={item.assignee?.id ?? null}
                    members={members}
                    isOwner={isOwner}
                    currentUserId={session!.user.id}
                  />
                </AttentionRow>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="card padded workload relative">
        <div className="between flex-wrap gap-3">
          <h2>Performance: {formatRangeLabel(range)}</h2>
          <div className="flex min-w-0 items-center gap-2">
          <div className="segments" style={{ margin: 0 }}>
            {[
              { label: "7 days", days: 7 },
              { label: "30 days", days: 30 },
              { label: "90 days", days: 90 },
            ].map((p) => {
              const toDate = new Date();
              const fromDate = new Date(toDate.getTime() - p.days * 24 * 60 * 60 * 1000);
              return (
                <Link
                  key={p.label}
                  href={rangeLink({ from: dateInput(fromDate), to: dateInput(toDate) })}
                  className="btn btn-sm"
                >
                  {p.label}
                </Link>
              );
            })}
          </div>
            <details className="shrink-0 md:relative">
              <summary className="btn btn-sm" style={{ listStyle: "none" }}>
                Custom
              </summary>
              <form
                action="/operations"
                className="card padded absolute inset-x-4 z-10 mt-1.5 flex items-end gap-2.5 md:inset-x-auto md:right-0 md:top-[calc(100%+6px)] md:mt-0 md:w-80"
                style={{ boxShadow: "0 10px 30px #14192718" }}
              >
                <label className="min-w-0 flex-1">
                  <small>From</small>
                  <input name="from" type="date" defaultValue={dateInput(range.from)} />
                </label>
                <label className="min-w-0 flex-1">
                  <small>To</small>
                  <input name="to" type="date" defaultValue={dateInput(range.to)} />
                </label>
                <button type="submit" className="btn primary btn-sm">
                  Apply
                </button>
              </form>
            </details>
          </div>
        </div>

        <div className="opsMetrics">
          {metrics.map((m) => (
            <div key={m.key} className="card opsMetricCard">
              <small>{m.label}</small>
              <strong className="opsMetricVal">{m.value}</strong>
              <small>{m.detail}</small>
              {m.href && (
                <Link href={m.href} className="link" style={{ marginTop: "auto", paddingTop: 6 }}>
                  See records
                  <ArrowRight size={14} />
                </Link>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="card padded workload">
        <div className="between">
          <h2>Workload</h2>
          <small>Open orders, returns, and conversations per teammate</small>
        </div>

        {workload.length === 0 ? (
          <p className="empty">No team members yet.</p>
        ) : (
          <div style={{ marginTop: 14 }}>
            {workload.map((w) => {
              const total = w.openOrders + w.openReturns + w.openConversations;
              const max = Math.max(
                1,
                ...workload.map((x) => x.openOrders + x.openReturns + x.openConversations)
              );
              return (
                <div key={w.userId} className="workRow">
                  <Avatar name={w.name} />
                  <b style={{ minWidth: 160 }}>
                    {w.name}
                    <small>{w.role === "OWNER" ? "Owner" : "Staff"}</small>
                  </b>
                  <div style={{ flex: 2, minWidth: 220 }}>
                    <div
                      style={{
                        display: "flex",
                        height: 10,
                        borderRadius: 999,
                        overflow: "hidden",
                        background: "#eef0f5",
                      }}
                      aria-hidden="true"
                    >
                      <div style={{ display: "flex", height: "100%", gap: 2, width: `${(total / max) * 100}%` }}>
                        {w.openOrders > 0 && (
                          <span
                            style={{
                              borderRadius: 999,
                              background: "var(--blue)",
                              flexGrow: w.openOrders,
                              flexBasis: 0,
                            }}
                          />
                        )}
                        {w.openReturns > 0 && (
                          <span
                            style={{
                              borderRadius: 999,
                              background: "#f0a41c",
                              flexGrow: w.openReturns,
                              flexBasis: 0,
                            }}
                          />
                        )}
                        {w.openConversations > 0 && (
                          <span
                            style={{
                              borderRadius: 999,
                              background: "#087a62",
                              flexGrow: w.openConversations,
                              flexBasis: 0,
                            }}
                          />
                        )}
                      </div>
                    </div>
                    <small style={{ marginTop: 6 }}>
                      {w.openOrders} open orders, {w.openReturns} open returns, {w.openConversations} open
                      conversations
                    </small>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

/** One overdue item: who and why on the left; the money and its owner's initials on the right. */
function AttentionRow({
  item,
  children,
}: {
  item: Awaited<ReturnType<typeof getAttentionItems>>["items"][number];
  children: React.ReactNode;
}) {
  const title = item.customer ?? item.reference;
  const ref = item.customer && item.reference !== item.customer ? item.reference : null;
  const Icon = KIND_ICON[item.kind];
  return (
    <div className={`attnRow sev-${item.severity}`}>
      <span className="attnIcon" aria-hidden="true">
        <Icon size={18} />
      </span>
      <Link href={item.href} className="attnText">
        <span className="attnTitle">
          <b>{title}</b>
          {ref && <span className="attnRef font-mono">{ref}</span>}
        </span>
        <small>{item.reasons.join(", ")}</small>
      </Link>
      <b className="attnMoney font-tabular">
        {item.amountCents !== null ? formatMoney(item.amountCents) : ""}
      </b>
      <span className="attnSev">
        <SeverityBadge severity={item.severity} />
      </span>
      <div
        className="attnOwner"
        title={item.assignee ? `Assigned to ${item.assignee.name}` : "Unassigned, tap to assign"}
      >
        {item.assignee ? (
          <Avatar name={item.assignee.name} size="sm" />
        ) : (
          <span className="attnNobody">
            <UserRound size={14} />
          </span>
        )}
        <UserRound size={14} className="attnOwnerIcon" aria-hidden="true" />
        {children}
      </div>
    </div>
  );
}
