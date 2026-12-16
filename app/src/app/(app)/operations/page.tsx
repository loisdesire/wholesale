import Link from "next/link";
import { ArrowRight, ArrowUpRight, SlidersHorizontal } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { auth } from "@/lib/auth";
import { getAttentionItems, getOperationalMetrics, getOutOfStockProducts } from "@/lib/operations";
import { dateInput, formatRangeLabel, parseRange } from "@/lib/reports";
import { listOrganizationMembers } from "@/lib/membership";
import { formatMoney } from "@/lib/format";
import { SeverityBadge } from "@/components/status-badge";
import { AssigneeControl } from "@/components/assignee-control";
import "@/components/dispatch/management/management.css";

export const metadata = { title: "Operations" };

export default async function OperationsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { from, to } = await searchParams;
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

  const rangeLink = (overrides: Record<string, string>) => {
    const next = new URLSearchParams({ from: dateInput(range.from), to: dateInput(range.to), ...overrides });
    return `/operations?${next.toString()}`;
  };

  return (
    <div className="admin">
      <div className="heading between">
        <div>
          <h1>Operations</h1>
          <p>Overdue work, operational metrics, and team workload.</p>
        </div>
        <div className="tools" style={{ marginTop: 0 }}>
          {isOwner && (
            <Link href="/operations/settings" className="btn">
              <SlidersHorizontal size={16} />
              Alert thresholds
            </Link>
          )}
          <Link href="/reports" className="btn">
            Reports
            <ArrowUpRight size={16} />
          </Link>
        </div>
      </div>

      {outOfStock.length > 0 && (
        <section
          className="card padded"
          style={{ background: "#fff8eb", borderColor: "#f3d8a8", marginBottom: 22 }}
        >
          <div className="between">
            <b className="owed">
              {outOfStock.length} active product{outOfStock.length === 1 ? " is" : "s are"} out of stock
            </b>
            <Link href="/catalogue" className="link">
              Review the catalogue
              <ArrowRight size={14} />
            </Link>
          </div>
          <p style={{ marginTop: 6 }}>
            {outOfStock
              .slice(0, 8)
              .map((p) => `${p.name} (${p.sku})`)
              .join(", ")}
            {outOfStock.length > 8 ? `, and ${outOfStock.length - 8} more` : ""}.
          </p>
        </section>
      )}

      <section id="attention" className="card padded workload">
        <div className="between">
          <h2>
            Needs attention {attention.length > 0 && <em>{attention.length}</em>}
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
              At least one category below has more overdue items than fit here, so some are not shown. Clear the ones
              you see and check back.
            </small>
          </div>
        )}

        {attention.length === 0 ? (
          <p className="empty">Nothing is overdue right now.</p>
        ) : (
          <div style={{ marginTop: 14 }}>
            {attention.map((item) => (
              <div key={item.key} className="workRow">
                <SeverityBadge severity={item.severity} />
                <Link href={item.href} className="workLink">
                  <b>
                    {item.reference}
                    {item.customer ? ` · ${item.customer}` : ""}
                  </b>
                  <small>{item.reasons.join(" · ")}</small>
                </Link>
                {item.amountCents !== null && <b>{formatMoney(item.amountCents)}</b>}
                <AssigneeControl
                  kind={item.kind}
                  id={item.id}
                  currentAssigneeId={item.assignee?.id ?? null}
                  members={members}
                  isOwner={isOwner}
                  currentUserId={session!.user.id}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card padded workload">
        <div className="between">
          <h2>Performance · {formatRangeLabel(range)}</h2>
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
            <details style={{ position: "relative" }}>
              <summary className="btn btn-sm" style={{ listStyle: "none" }}>
                Custom
              </summary>
              <form
                action="/operations"
                className="card padded"
                style={{
                  position: "absolute",
                  right: 0,
                  top: "calc(100% + 6px)",
                  zIndex: 10,
                  display: "flex",
                  alignItems: "flex-end",
                  gap: 10,
                  minWidth: 320,
                  boxShadow: "0 10px 30px #14192718",
                }}
              >
                <label style={{ flex: 1 }}>
                  <small>From</small>
                  <input name="from" type="date" defaultValue={dateInput(range.from)} />
                </label>
                <label style={{ flex: 1 }}>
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
                      {w.openOrders} open orders · {w.openReturns} open returns · {w.openConversations} open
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
