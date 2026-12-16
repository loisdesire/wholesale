"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { formatDateTime, formatMoney } from "@/lib/format";
import { channelLabel } from "@/lib/channel-labels";
import { OrderStatusBadge } from "@/components/status-badge";
import { Avatar } from "@/components/avatar";
import { applyBulkAssignAction, previewBulkAssignAction, type BulkAssignOutcome } from "../operations/actions";
import { confirmOrderAction, markPaidAction } from "./actions";

export type OrderRow = {
  id: string;
  reference: string;
  customerName: string | null;
  customerPhone: string;
  channel: string | null;
  units: number;
  firstItemName: string | null;
  status: string;
  createdAt: Date;
  totalCents: number;
  currency: string;
  assignedToName: string | null;
};

/** Spacious 5-column Stitch Orders table with 1-click Confirm / Mark paid quick actions and owner bulk-assign. */
export function OrdersTable({
  orders,
  members,
  canBulkAssign,
}: {
  orders: OrderRow[];
  members: { id: string; name: string }[];
  canBulkAssign: boolean;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [assigneeId, setAssigneeId] = useState("");
  const [preview, setPreview] = useState<BulkAssignOutcome | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const okCount = preview?.filter((r) => r.ok).length ?? 0;

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setPreview(null);
  };
  const toggleAll = () => {
    setSelected((prev) => (prev.size === orders.length ? new Set() : new Set(orders.map((o) => o.id))));
    setPreview(null);
  };

  const runPreview = () =>
    startTransition(async () => {
      setPreview(await previewBulkAssignAction([...selected], assigneeId || null));
    });
  const apply = () =>
    startTransition(async () => {
      await applyBulkAssignAction([...selected], assigneeId || null);
      setSelected(new Set());
      setPreview(null);
      router.refresh();
    });

  const handleQuickConfirm = (orderId: string) => {
    setActionError(null);
    setBusyOrderId(orderId);
    startTransition(async () => {
      const res = await confirmOrderAction(orderId, false, { error: null });
      setBusyOrderId(null);
      if (res.error) setActionError(res.error);
      else router.refresh();
    });
  };

  const handleQuickMarkPaid = (orderId: string) => {
    setActionError(null);
    setBusyOrderId(orderId);
    startTransition(async () => {
      const res = await markPaidAction(orderId);
      setBusyOrderId(null);
      if (res.error) setActionError(res.error);
      else router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {actionError && (
        <div role="alert" className="rounded-xl border border-status-attention-fg/30 bg-status-attention-bg px-4 py-2.5 text-sm text-status-attention-fg">
          {actionError}
        </div>
      )}

      {canBulkAssign && selected.size > 0 && (
        <div className="card flex flex-col gap-3 border-accent/40 bg-accent-soft p-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-ink">{selected.size} selected</span>
            <select
              aria-label="Assign selected orders to"
              value={assigneeId}
              onChange={(e) => {
                setAssigneeId(e.target.value);
                setPreview(null);
              }}
              className="input input-sm"
            >
              <option value="">Unassign</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <button type="button" onClick={runPreview} disabled={pending} className="btn btn-secondary btn-sm">
              Preview
            </button>
            <button type="button" onClick={apply} disabled={pending} className="btn btn-primary btn-sm">
              Apply
            </button>
          </div>
          {preview && (
            <div className="rounded-lg bg-surface p-2.5 text-xs">
              <p className="font-medium text-ink">
                {okCount} will update, {preview.length - okCount} skipped
              </p>
              <ul className="mt-1 flex flex-col gap-0.5 text-text-muted">
                {preview.map((r) => (
                  <li key={r.orderId}>
                    {r.reference ?? r.orderId}: {r.ok ? "will update" : r.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Mobile list */}
      <ul className="card divide-y divide-line overflow-hidden md:hidden">
        {orders.map((o) => (
          <li key={o.id}>
            <Link href={`/orders/${o.id}`} className="mrow">
              <Avatar name={o.customerName ?? o.customerPhone} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-ink">{o.customerName ?? "Unnamed"}</span>
                <span className="block truncate text-xs text-text-muted">
                  <span className="font-mono">{o.reference}</span> · {o.units} units
                  {o.firstItemName ? ` · ${o.firstItemName}` : ""}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className="font-tabular font-semibold text-ink">{formatMoney(o.totalCents, o.currency)}</span>
                <OrderStatusBadge status={o.status} />
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {/* Desktop 5-column spacious table */}
      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              {canBulkAssign && (
                <th className="w-10 py-3.5 pl-4 pr-2">
                  <input
                    type="checkbox"
                    checked={selected.size === orders.length && orders.length > 0}
                    onChange={toggleAll}
                    aria-label="Select all"
                  />
                </th>
              )}
              <th className={`py-3.5 pr-4 ${canBulkAssign ? "" : "pl-5"}`}>Order &amp; Date</th>
              <th className="py-3.5 pr-4">Buyer</th>
              <th className="py-3.5 pr-4">Items</th>
              <th className="py-3.5 pr-4">Status</th>
              <th className="py-3.5 pl-4 pr-5 text-right">Total &amp; Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {orders.map((o) => {
              const isBusy = pending && busyOrderId === o.id;
              return (
                <tr key={o.id} className="transition-colors hover:bg-paper/60">
                  {canBulkAssign && (
                    <td className="py-4 pl-4 pr-2">
                      <input
                        type="checkbox"
                        checked={selected.has(o.id)}
                        onChange={() => toggle(o.id)}
                        aria-label={`Select ${o.reference}`}
                      />
                    </td>
                  )}
                  <td className={`py-4 pr-4 ${canBulkAssign ? "" : "pl-5"}`}>
                    <Link
                      href={`/orders/${o.id}`}
                      className="font-mono text-[13px] font-semibold text-ink underline-offset-4 hover:text-accent hover:underline"
                    >
                      {o.reference}
                    </Link>
                    <p className="mt-0.5 text-xs text-text-muted">{formatDateTime(o.createdAt)}</p>
                  </td>
                  <td className="py-4 pr-4">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={o.customerName ?? o.customerPhone} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">{o.customerName ?? "Unnamed"}</p>
                        <p className="text-xs text-text-muted">
                          {o.channel ? channelLabel(o.channel) : o.customerPhone}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-4 pr-4 text-sm text-ink">
                    <span>
                      {o.units} {o.units === 1 ? "unit" : "units"}
                    </span>
                    {o.firstItemName && <span className="text-text-muted"> · {o.firstItemName}</span>}
                  </td>
                  <td className="py-4 pr-4">
                    <OrderStatusBadge status={o.status} />
                  </td>
                  <td className="py-4 pl-4 pr-5">
                    <div className="flex items-center justify-end gap-3">
                      <span className="font-tabular font-semibold text-ink">
                        {formatMoney(o.totalCents, o.currency)}
                      </span>
                      {o.status === "DRAFT" ? (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => handleQuickConfirm(o.id)}
                          className="btn btn-secondary btn-sm"
                        >
                          {isBusy ? "Confirming..." : "Confirm"}
                        </button>
                      ) : o.status === "CONFIRMED" ? (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => handleQuickMarkPaid(o.id)}
                          className="btn btn-secondary btn-sm"
                        >
                          {isBusy ? "Saving..." : "Mark paid"}
                        </button>
                      ) : (
                        <Link
                          href={`/orders/${o.id}`}
                          aria-label={`Open ${o.reference}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-paper hover:text-ink"
                        >
                          <ChevronRight size={16} />
                        </Link>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
