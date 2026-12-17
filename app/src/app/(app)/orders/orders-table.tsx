"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { formatDateTime, formatMoney, formatRelativeTime } from "@/lib/format";
import { startTapBar } from "@/components/tap-feedback";
import { OrderStatusBadge } from "@/components/status-badge";
import { Avatar } from "@/components/avatar";
import {
  applyBulkAssignAction,
  previewBulkAssignAction,
  type BulkAssignOutcome,
} from "../operations/actions";
import { confirmOrderAction, markPaidAction } from "./actions";

export type OrderRow = {
  id: string;
  reference: string;
  customerName: string | null;
  customerPhone: string;
  channel: string | null;
  units: number;
  firstItemName: string | null;
  itemCount: number;
  status: string;
  createdAt: Date;
  totalCents: number;
  currency: string;
  assignedToName: string | null;
};

/** "2 × Star jean", or "18 units of 3 products" when there's more than one. */
function whatWasOrdered(o: OrderRow) {
  if (o.itemCount === 0 || !o.firstItemName) return "No items yet";
  if (o.itemCount === 1) return `${o.units} × ${o.firstItemName}`;
  return `${o.units} units of ${o.itemCount} products`;
}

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
  // Phones: long-press a row to start selecting; while anything is selected a tap toggles.
  const selecting = canBulkAssign && selected.size > 0;
  const press = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  const [assigneeId, setAssigneeId] = useState("");
  const [preview, setPreview] = useState<BulkAssignOutcome | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const okCount = preview?.filter((r) => r.ok).length ?? 0;
  const open = (id: string) => {
    startTapBar();
    router.push(`/orders/${id}`);
  };

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setPreview(null);
  };
  const clearSelection = () => {
    setSelected(new Set());
    setPreview(null);
  };

  const startPress = (id: string, e: React.PointerEvent) => {
    // A new touch: forget a finished long press whose click never came (phones often skip it).
    press.current = null;
    if (!canBulkAssign || selecting) return;
    const timer = window.setTimeout(() => {
      if (!press.current) return;
      press.current.fired = true;
      navigator.vibrate?.(15);
      toggle(id);
    }, 480);
    press.current = { timer, x: e.clientX, y: e.clientY, fired: false };
  };
  const endPress = () => {
    if (press.current && !press.current.fired) {
      window.clearTimeout(press.current.timer);
      press.current = null;
    }
  };
  const movePress = (e: React.PointerEvent) => {
    const p = press.current;
    if (p && !p.fired && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) endPress();
  };
  const rowClick = (id: string, e: React.MouseEvent) => {
    const skip = () => {
      e.preventDefault();
      (e.nativeEvent as MouseEvent & { dispatchNoNav?: boolean }).dispatchNoNav = true;
    };
    if (press.current?.fired) {
      // The long press already selected this row; don't also open it.
      press.current = null;
      skip();
      return;
    }
    if (selecting) {
      skip();
      toggle(id);
    }
  };

  const toggleAll = () => {
    setSelected((prev) =>
      prev.size === orders.length ? new Set() : new Set(orders.map((o) => o.id)),
    );
    setPreview(null);
  };

  const runPreview = () =>
    startTransition(async () => {
      setPreview(
        await previewBulkAssignAction([...selected], assigneeId || null),
      );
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
    <>
      {actionError && (
        <div
          role="alert"
          className="mx-6 mb-3 rounded-[9px] border border-[#f5d0d5] bg-[#fff5f6] px-4 py-2.5 text-[13px] text-[#a62d32]"
        >
          {actionError}
        </div>
      )}

      {canBulkAssign && selected.size > 0 && (
        <div className="mx-6 mb-4 flex flex-col gap-3 rounded-[12px] border border-[#d6deff] bg-[#f4f6ff] p-3">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="font-medium text-[#141927]">
              {selected.size} selected
            </span>
            <button type="button" className="link" onClick={clearSelection}>
              Clear
            </button>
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
            <button
              type="button"
              onClick={runPreview}
              disabled={pending}
              className="btn btn-sm"
            >
              Preview
            </button>
            <button
              type="button"
              onClick={apply}
              disabled={pending}
              className="btn primary btn-sm"
            >
              Apply
            </button>
          </div>
          {preview && (
            <div className="rounded-[9px] bg-white p-2.5 text-xs">
              <p className="font-medium text-[#141927]">
                {okCount} will update, {preview.length - okCount} skipped
              </p>
              <ul className="mt-1 flex flex-col gap-0.5 text-[#697184]">
                {preview.map((r) => (
                  <li key={r.orderId}>
                    {r.reference ?? r.orderId}:{" "}
                    {r.ok ? "will update" : r.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Phone: one simple stacked row per order. The desktop grid below is hidden at this width. */}
      <ul className="orderMrows">
        {orders.map((o) => (
          <li key={o.id} className={`orderMrow ${selected.has(o.id) ? "picked" : ""}`}>
            {selecting && (
              <label className="orderMrowPick">
                <input
                  type="checkbox"
                  checked={selected.has(o.id)}
                  onChange={() => toggle(o.id)}
                  aria-label={`Select ${o.reference}`}
                  className="h-4 w-4 accent-[#304fff]"
                />
              </label>
            )}
            <Link
              href={`/orders/${o.id}`}
              className="orderMrowLink"
              onPointerDown={(e) => startPress(o.id, e)}
              onPointerMove={movePress}
              onPointerUp={endPress}
              onPointerCancel={endPress}
              onContextMenu={(e) => canBulkAssign && e.preventDefault()}
              onClick={(e) => rowClick(o.id, e)}
            >
              {/* Right column reads status, then when, then the amount. */}
              <span className="orderMrowLine">
                <b className="orderMrowName">{o.customerName ?? "Unnamed"}</b>
                <OrderStatusBadge status={o.status} />
              </span>
              <span className="orderMrowLine">
                <small className="orderMrowMeta">{whatWasOrdered(o)}</small>
                <small className="orderMrowTime">{formatRelativeTime(o.createdAt)}</small>
              </span>
              <span className="orderMrowLine">
                <small className="orderMrowRef font-mono">{o.reference}</small>
                <b className="font-tabular">{formatMoney(o.totalCents, o.currency)}</b>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <div
        className={`record recordLabels ${canBulkAssign ? "recordSelectable" : ""}`}
      >
        {canBulkAssign && (
          <input
            type="checkbox"
            checked={selected.size === orders.length && orders.length > 0}
            onChange={toggleAll}
            aria-label="Select all"
            className="h-4 w-4 accent-[#304fff]"
          />
        )}
        <span>Customer</span>
        <span>Order</span>
        <span>Status</span>
        <span>Amount</span>
      </div>

      {orders.map((o) => {
        const isBusy = pending && busyOrderId === o.id;
        return (
          <div
            key={o.id}
            role="link"
            tabIndex={0}
            onClick={() => open(o.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                open(o.id);
              }
            }}
            className={`record cursor-pointer ${canBulkAssign ? "recordSelectable" : ""}`}
          >
            {canBulkAssign && (
              <input
                type="checkbox"
                checked={selected.has(o.id)}
                onClick={(e) => e.stopPropagation()}
                onChange={() => toggle(o.id)}
                aria-label={`Select ${o.reference}`}
                className="h-4 w-4 accent-[#304fff]"
              />
            )}
            <span className="buyer">
              <Avatar name={o.customerName ?? o.customerPhone} />
              <span>
                <b>{o.customerName ?? "Unnamed"}</b>
                <small>{formatDateTime(o.createdAt)}</small>
              </span>
            </span>
            <span>
              <Link
                href={`/orders/${o.id}`}
                onClick={(e) => e.stopPropagation()}
                className="font-medium hover:underline"
              >
                {o.reference}
              </Link>
              <small>
                {o.units} {o.units === 1 ? "unit" : "units"}
                {o.firstItemName ? `, ${o.firstItemName}` : ""}
              </small>
            </span>
            <OrderStatusBadge status={o.status} />
            <div
              className="flex flex-col items-end gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              <b>{formatMoney(o.totalCents, o.currency)}</b>
              {o.status === "DRAFT" && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => handleQuickConfirm(o.id)}
                  className="btn btn-sm"
                >
                  {isBusy ? "Confirming..." : "Confirm"}
                </button>
              )}
              {o.status === "CONFIRMED" && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => handleQuickMarkPaid(o.id)}
                  className="btn btn-sm"
                >
                  {isBusy ? "Saving..." : "Mark paid"}
                </button>
              )}
            </div>
            <ChevronRight size={16} />
          </div>
        );
      })}
    </>
  );
}
