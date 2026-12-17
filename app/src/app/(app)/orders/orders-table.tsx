"use client";

import { useState, useTransition } from "react";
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
  status: string;
  createdAt: Date;
  totalCents: number;
  currency: string;
  assignedToName: string | null;
};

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
  // Phones hide the tick boxes until "Select" is pressed; they are only for bulk assigning.
  const [selecting, setSelecting] = useState(false);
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
      {canBulkAssign && orders.length > 0 && (
        <div className="orderMrowsTools">
          <button
            type="button"
            className="link"
            onClick={() => {
              if (selecting) {
                setSelected(new Set());
                setPreview(null);
              }
              setSelecting(!selecting);
            }}
          >
            {selecting ? "Done" : "Select"}
          </button>
        </div>
      )}
      <ul className="orderMrows">
        {orders.map((o) => (
          <li key={o.id} className="orderMrow">
            {canBulkAssign && selecting && (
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
            <Link href={`/orders/${o.id}`} className="orderMrowLink">
              <span className="orderMrowLine">
                <b className="orderMrowName">{o.customerName ?? "Unnamed"}</b>
                <b className="font-tabular">{formatMoney(o.totalCents, o.currency)}</b>
              </span>
              <span className="orderMrowLine">
                <small className="orderMrowMeta">
                  {o.reference}, {o.units} {o.units === 1 ? "unit" : "units"}
                  {o.firstItemName ? `, ${o.firstItemName}` : ""}
                </small>
                <OrderStatusBadge status={o.status} />
              </span>
              <small className="orderMrowTime">{formatRelativeTime(o.createdAt)}</small>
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
