"use client";

import { useState, useMemo } from "react";
import { PLAN_LIMITS } from "@/lib/plans";
import { formatDateTime } from "@/lib/format";
import { SubscriptionStatusBadge } from "@/components/status-badge";
import { AdminRowActions } from "./row-actions";
import type { PlatformOrganizationOverview } from "@/lib/platform-admin";
import {
  Search,
  Building2,
  Calendar,
  Users,
  ShoppingBag,
  Clock,
  AlertTriangle,
  ArrowUpDown,
  MessagesSquare,
} from "lucide-react";

type Props = {
  overview: PlatformOrganizationOverview[];
};

type StatusFilter = "ALL" | "ACTIVE" | "TRIALING" | "PAST_DUE" | "CANCELED";

export function AdminTable({ overview }: Props) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [sortField, setSortField] = useState<"name" | "createdAt" | "orders">("name");
  const [sortAsc, setSortAsc] = useState(true);

  const counts = useMemo(() => {
    return {
      ALL: overview.length,
      ACTIVE: overview.filter((o) => o.subscriptionStatus === "ACTIVE").length,
      TRIALING: overview.filter((o) => o.subscriptionStatus === "TRIALING").length,
      PAST_DUE: overview.filter((o) => o.subscriptionStatus === "PAST_DUE").length,
      CANCELED: overview.filter((o) => o.subscriptionStatus === "CANCELED").length,
    };
  }, [overview]);

  const filtered = useMemo(() => {
    return overview
      .filter((org) => {
        if (statusFilter !== "ALL" && org.subscriptionStatus !== statusFilter) {
          return false;
        }
        if (search.trim()) {
          const q = search.toLowerCase().trim();
          return (
            org.name.toLowerCase().includes(q) ||
            org.id.toLowerCase().includes(q) ||
            PLAN_LIMITS[org.plan].label.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortField === "name") {
          cmp = a.name.localeCompare(b.name);
        } else if (sortField === "createdAt") {
          cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        } else if (sortField === "orders") {
          cmp = a.ordersThisPeriod - b.ordersThisPeriod;
        }
        return sortAsc ? cmp : -cmp;
      });
  }, [overview, search, statusFilter, sortField, sortAsc]);

  function toggleSort(field: "name" | "createdAt" | "orders") {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  }

  const [currentTimestamp] = useState(() => Date.now());

  function getRunwayLabel(org: PlatformOrganizationOverview) {
    if (org.subscriptionStatus === "TRIALING" && org.trialEndsAt) {
      const msLeft = new Date(org.trialEndsAt).getTime() - currentTimestamp;
      const daysLeft = Math.ceil(msLeft / (24 * 60 * 60 * 1000));
      if (daysLeft < 0) {
        return (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--muted)" }}>
            <AlertTriangle size={12} style={{ color: "#b06a00" }} />
            Ended {formatDateTime(org.trialEndsAt).split(",")[0]}
          </span>
        );
      }
      return (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--muted)" }}>
          <Clock size={12} style={{ color: "var(--blue)" }} />
          <b style={{ color: "#141927" }}>{daysLeft}d runway</b>
          <span>({formatDateTime(org.trialEndsAt).split(",")[0]})</span>
        </span>
      );
    }

    if (org.currentPeriodEnd) {
      return (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--muted)" }}>
          <Calendar size={12} />
          <span>Renews {formatDateTime(org.currentPeriodEnd).split(",")[0]}</span>
        </span>
      );
    }

    return <small>-</small>;
  }

  return (
    <div>
      <div className="between" style={{ marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
        <div className="segments">
          {(["ALL", "ACTIVE", "TRIALING", "PAST_DUE"] as const).map((key) => {
            const count = counts[key];
            const isActive = statusFilter === key;
            const labels: Record<StatusFilter, string> = {
              ALL: "All tenants",
              ACTIVE: "Active",
              TRIALING: "Trialing",
              PAST_DUE: "Past due",
              CANCELED: "Canceled",
            };

            return (
              <button key={key} type="button" aria-pressed={isActive} onClick={() => setStatusFilter(key)}>
                {labels[key]} <em>{count}</em>
              </button>
            );
          })}
        </div>

        <div className="w-full md:w-auto" style={{ position: "relative", minWidth: 230 }}>
          <Search
            size={15}
            style={{
              position: "absolute",
              left: 11,
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--muted)",
              pointerEvents: "none",
            }}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter organizations..."
            style={{ paddingLeft: 34, paddingBlock: 8, fontSize: 13 }}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty">
          <Building2 size={28} style={{ margin: "0 auto 8px", color: "var(--muted)" }} />
          <b>No organizations match filter</b>
          <small style={{ marginTop: 4 }}>
            Try another search or status.
          </small>
        </div>
      ) : (
        <>
        {/* Phones: stacked rows (design rule: no side-scrolling tables below md). */}
        <ul className="divide-y divide-line border-t border-line md:hidden">
          {filtered.map((org) => {
            const planLimit = PLAN_LIMITS[org.plan];
            return (
              <li key={org.id} className="flex flex-col gap-2 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <b className="block truncate">{org.name}</b>
                    <small className="block text-text-muted">
                      Joined {formatDateTime(org.createdAt).split(",")[0]}
                    </small>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="status Neutral">{planLimit.label}</span>
                    <StatusBadgeFor org={org} now={currentTimestamp} />
                  </div>
                </div>
                <div className="text-sm">{getRunwayLabel(org)}</div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted font-tabular">
                  <span className={org.staffSeats > planLimit.staffSeats ? "owed" : undefined}>
                    Seats {org.staffSeats}/{planLimit.staffSeats}
                  </span>
                  <span className={org.ordersThisPeriod > planLimit.ordersPerMonth ? "owed" : undefined}>
                    Orders {org.ordersThisPeriod}/{planLimit.ordersPerMonth}
                  </span>
                  <span className={org.aiRepliesThisPeriod > planLimit.aiRepliesPerMonth ? "owed" : undefined}>
                    AI {org.aiRepliesThisPeriod}/{planLimit.aiRepliesPerMonth}
                  </span>
                </div>
                <AdminRowActions organizationId={org.id} status={org.subscriptionStatus} />
              </li>
            );
          })}
        </ul>
        <div className="hidden md:block" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)", background: "#fafbfc", color: "var(--muted)", fontSize: 12, textAlign: "left" }}>
                <th style={{ padding: "11px 12px" }}>
                  <button type="button" onClick={() => toggleSort("name")} style={{ fontWeight: 560, gap: 5 }}>
                    <span>Organization</span>
                    <ArrowUpDown size={12} />
                  </button>
                </th>
                <th style={{ padding: "11px 12px" }}>Plan</th>
                <th style={{ padding: "11px 12px" }}>Status</th>
                <th style={{ padding: "11px 12px" }}>Runway / cycle</th>
                <th style={{ padding: "11px 12px", textAlign: "right" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Users size={12} /> Seats
                  </span>
                </th>
                <th style={{ padding: "11px 12px", textAlign: "right" }}>
                  <button
                    type="button"
                    onClick={() => toggleSort("orders")}
                    style={{ marginLeft: "auto", fontWeight: 560, gap: 5 }}
                  >
                    <ShoppingBag size={12} />
                    <span>Orders (mo)</span>
                    <ArrowUpDown size={12} />
                  </button>
                </th>
                <th style={{ padding: "11px 12px", textAlign: "right" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <MessagesSquare size={12} /> AI usage
                  </span>
                </th>
                <th style={{ padding: "11px 12px", textAlign: "right" }}>Support action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((org) => {
                const planLimit = PLAN_LIMITS[org.plan];
                const seatsExceeded = org.staffSeats > planLimit.staffSeats;
                const ordersExceeded = org.ordersThisPeriod > planLimit.ordersPerMonth;
                const aiExceeded = org.aiRepliesThisPeriod > planLimit.aiRepliesPerMonth;

                return (
                  <tr key={org.id} style={{ borderBottom: "1px solid var(--line)" }}>
                    <td style={{ padding: "14px 12px" }}>
                      <b>{org.name}</b>
                      <small>
                        {org.id.slice(0, 12)}..., joined {formatDateTime(org.createdAt).split(",")[0]}
                      </small>
                    </td>

                    <td style={{ padding: "14px 12px" }}>
                      <span className="status Neutral">{planLimit.label}</span>
                    </td>

                    <td style={{ padding: "14px 12px" }}>
                      <StatusBadgeFor org={org} now={currentTimestamp} />
                    </td>

                    <td style={{ padding: "14px 12px" }}>{getRunwayLabel(org)}</td>

                    <td style={{ padding: "14px 12px", textAlign: "right" }}>
                      <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                        <span className={seatsExceeded ? "owed" : undefined}>
                          {org.staffSeats} <small style={{ display: "inline" }}>/ {planLimit.staffSeats}</small>
                        </span>
                        <progress value={org.staffSeats} max={planLimit.staffSeats} style={{ width: 76, height: 6 }} />
                      </div>
                    </td>

                    <td style={{ padding: "14px 12px", textAlign: "right" }}>
                      <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                        <span className={ordersExceeded ? "owed" : undefined}>
                          {org.ordersThisPeriod}{" "}
                          <small style={{ display: "inline" }}>/ {planLimit.ordersPerMonth}</small>
                        </span>
                        <progress
                          value={org.ordersThisPeriod}
                          max={planLimit.ordersPerMonth}
                          style={{ width: 88, height: 6 }}
                        />
                      </div>
                    </td>

                    <td style={{ padding: "14px 12px", textAlign: "right" }}>
                      <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                        <span className={aiExceeded ? "owed" : undefined}>
                          {org.aiRepliesThisPeriod}{" "}
                          <small style={{ display: "inline" }}>/ {planLimit.aiRepliesPerMonth}</small>
                        </span>
                        <progress
                          value={org.aiRepliesThisPeriod}
                          max={planLimit.aiRepliesPerMonth}
                          style={{ width: 76, height: 6 }}
                        />
                      </div>
                    </td>

                    <td style={{ padding: "14px 12px", textAlign: "right" }}>
                      <AdminRowActions organizationId={org.id} status={org.subscriptionStatus} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}
    </div>
  );
}

/** A trial whose end date has passed reads "Trial ended", never "Trialing". */
function StatusBadgeFor({ org, now }: { org: PlatformOrganizationOverview; now: number }) {
  if (org.subscriptionStatus === "TRIALING" && org.trialEndsAt && new Date(org.trialEndsAt).getTime() < now) {
    return <span className="status Payment">Trial ended</span>;
  }
  return <SubscriptionStatusBadge status={org.subscriptionStatus} />;
}
