"use client";

import { useState } from "react";
import Link from "next/link";
import { formatMoney } from "@/lib/format";

export type DemandBarItem = {
  productId: string;
  name: string;
  sku: string;
  units: number;
  revenueCents: number;
  orders: number;
};

export function ReportsDemandChart({ items }: { items: DemandBarItem[] }) {
  const top = items.slice(0, 8);
  const [selectedId, setSelectedId] = useState<string | null>(top[0]?.productId ?? null);
  if (top.length === 0) return null;

  const maxRev = Math.max(1, ...top.map((i) => i.revenueCents));
  const selected = top.find((i) => i.productId === selectedId) ?? top[0];

  return (
    <div className="card mb-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div>
          <p className="text-sm font-semibold text-ink">Top products by revenue</p>
          <p className="text-xs text-text-muted">Click any bar to inspect product performance</p>
        </div>
        {selected && (
          <div className="flex items-center gap-3 text-xs">
            <Link href={`/catalogue/${selected.productId}`} className="font-semibold text-accent hover:underline">
              {selected.name}
            </Link>
            <span className="font-tabular text-text-muted">
              {selected.units} units · {selected.orders} {selected.orders === 1 ? "order" : "orders"}
            </span>
            <span className="font-tabular font-semibold text-ink">{formatMoney(selected.revenueCents)}</span>
          </div>
        )}
      </div>

      <div className="mt-4 flex h-40 items-end gap-2 sm:gap-4" role="list" aria-label="Product revenue bars">
        {top.map((item) => {
          const pct = Math.max(6, Math.round((item.revenueCents / maxRev) * 100));
          const active = item.productId === selected?.productId;
          return (
            <button
              key={item.productId}
              type="button"
              onClick={() => setSelectedId(item.productId)}
              className="group flex min-w-0 flex-1 flex-col items-center gap-2 focus:outline-none"
              aria-pressed={active}
            >
              <div className="flex h-28 w-full items-end justify-center">
                <div
                  className={`w-full max-w-[44px] rounded-t-[7px] transition-all ${
                    active ? "bg-accent" : "bg-accent-soft group-hover:bg-accent/40"
                  }`}
                  style={{ height: `${pct}%` }}
                  title={`${item.name}: ${formatMoney(item.revenueCents)}`}
                />
              </div>
              <span className="w-full truncate text-center text-[11px] font-medium text-text-muted group-hover:text-ink">
                {item.sku}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
