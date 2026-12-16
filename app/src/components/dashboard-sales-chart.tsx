"use client";

import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, CalendarDays, ChevronDown } from "lucide-react";
import { formatMoney } from "@/lib/format";
import type { SalesPeriodSeries } from "@/lib/dashboard-sales";

function buildSmoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return "";
  return coords
    .map((pt, i) => {
      if (i === 0) return `M ${pt.x} ${pt.y}`;
      const prev = coords[i - 1];
      const cx = (prev.x + pt.x) / 2;
      return `C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
    })
    .join(" ");
}

function compactAxisLabel(cents: number, currency: string): string {
  const major = cents / 100;
  if (major === 0) return formatMoney(0, currency);
  if (major >= 1_000_000) {
    return `${formatMoney(0, currency).replace(/0$/, "")}${(major / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (major >= 1_000) {
    return `${formatMoney(0, currency).replace(/0$/, "")}${Math.round(major / 1_000)}k`;
  }
  return formatMoney(cents, currency);
}

export function DashboardSalesChart({
  periods,
  currency,
}: {
  periods: SalesPeriodSeries[];
  currency: string;
}) {
  const [selectedKey, setSelectedKey] = useState<"7d" | "30d" | "90d">("7d");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const active = periods.find((p) => p.key === selectedKey) ?? periods[0];

  const { curCoords, prevCoords, maxVal } = useMemo(() => {
    const rawMax = Math.max(
      ...active.points.map((p) => Math.max(p.currentCents, p.previousCents)),
      0,
    );
    const ceiling = rawMax > 0 ? Math.ceil(rawMax * 1.15) : 100_000;
    const toCoords = (vals: number[]) =>
      vals.map((v, i) => ({
        x: (i / Math.max(1, vals.length - 1)) * 600,
        y: 148 - (v / ceiling) * 132,
      }));
    return {
      curCoords: toCoords(active.points.map((p) => p.currentCents)),
      prevCoords: toCoords(active.points.map((p) => p.previousCents)),
      maxVal: ceiling,
    };
  }, [active]);

  const curPath = buildSmoothPath(curCoords);
  const prevPath = buildSmoothPath(prevCoords);
  const areaPath = curPath ? `${curPath} L 600 156 L 0 156 Z` : "";
  const activeIdx = hoverIdx ?? active.points.length - 1;
  const activePt = active.points[activeIdx];
  const activeCoord = curCoords[activeIdx];

  return (
    <section className="card flex flex-col justify-between p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[18px] font-semibold tracking-[-0.036em] text-ink">Total sales</h2>
        <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-[9px] border border-line bg-surface px-3 py-1.5 text-[13px] font-medium text-ink shadow-2xs transition-colors hover:border-line-strong">
          <CalendarDays size={15} className="text-text-muted" />
          <span>{active.label}</span>
          <ChevronDown size={14} className="text-text-muted" />
          <select
            aria-label="Sales period"
            value={selectedKey}
            onChange={(e) => {
              setSelectedKey(e.target.value as "7d" | "30d" | "90d");
              setHoverIdx(null);
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          >
            {periods.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-2 flex flex-wrap items-baseline gap-2.5">
        <p className="font-tabular text-[clamp(29px,2.5vw,40px)] font-semibold leading-tight tracking-[-0.05em] text-ink">
          {formatMoney(active.totalCents, currency)}
        </p>
        {active.growthPct !== null && (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-tabular text-[12px] font-semibold ${
              active.growthPct >= 0
                ? "bg-status-success-bg text-status-success-fg"
                : "bg-status-attention-bg text-status-attention-fg"
            }`}
          >
            {active.growthPct >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
            {Math.abs(active.growthPct)}%
          </span>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-4 text-[12px] text-text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-accent" />
          This period
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 border-t-2 border-dashed border-[#9aa3b8]" />
          Previous period ({formatMoney(active.prevTotalCents, currency)})
        </span>
      </div>

      {/* Interactive SVG spline chart */}
      <div className="relative mt-5 h-44 select-none">
        <div
          className="relative ml-12 h-36"
          onPointerLeave={() => setHoverIdx(null)}
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = (e.clientX - rect.left) / Math.max(1, rect.width);
            const idx = Math.min(
              active.points.length - 1,
              Math.max(0, Math.round(ratio * (active.points.length - 1))),
            );
            setHoverIdx(idx);
          }}
        >
          {[1, 0.66, 0.33, 0].map((frac) => (
            <div
              key={frac}
              className="pointer-events-none absolute inset-x-0 border-t border-dashed border-line/80"
              style={{ top: `${(1 - frac) * 92}%` }}
            >
              <span className="absolute -left-12 -top-2 w-10 text-right font-tabular text-[11px] text-text-muted">
                {compactAxisLabel(Math.round(maxVal * frac), currency)}
              </span>
            </div>
          ))}

          <svg viewBox="0 0 600 156" preserveAspectRatio="none" className="h-full w-full overflow-visible">
            <defs>
              <linearGradient id="dispatch-sales-wash" x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="#304fff" stopOpacity="0.22" />
                <stop offset="1" stopColor="#304fff" stopOpacity="0.01" />
              </linearGradient>
            </defs>
            {areaPath && <path d={areaPath} fill="url(#dispatch-sales-wash)" />}
            {prevPath && (
              <path
                d={prevPath}
                stroke="#b7bfd2"
                strokeDasharray="5 6"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                fill="none"
              />
            )}
            {curPath && (
              <path
                d={curPath}
                stroke="#304fff"
                strokeWidth="2.8"
                vectorEffect="non-scaling-stroke"
                fill="none"
              />
            )}
          </svg>

          {activeCoord && activePt && (
            <div
              className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-accent shadow-sm"
              style={{
                left: `${(activeCoord.x / 600) * 100}%`,
                top: `${(activeCoord.y / 156) * 100}%`,
              }}
            >
              {hoverIdx !== null && (
                <div
                  className={`absolute -top-8 whitespace-nowrap rounded-md bg-ink px-2 py-0.5 font-tabular text-[11px] font-semibold text-white shadow-sm ${
                    activeIdx >= active.points.length - 1 ? "right-0" : "-translate-x-1/2 left-1/2"
                  }`}
                >
                  {activePt.label}: {formatMoney(activePt.currentCents, currency)}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="ml-12 mt-2 flex justify-between text-[11px] text-text-muted">
          {active.points.map((pt, i) => (
            <span key={i}>{pt.label}</span>
          ))}
        </div>
      </div>

      {/* Screen-reader & keyboard accessible data table */}
      <table className="sr-only">
        <caption>{active.label} sales breakdown</caption>
        <thead>
          <tr>
            <th>Period</th>
            <th>Current</th>
            <th>Previous</th>
          </tr>
        </thead>
        <tbody>
          {active.points.map((pt, i) => (
            <tr key={i}>
              <td>{pt.label}</td>
              <td>{formatMoney(pt.currentCents, currency)}</td>
              <td>{formatMoney(pt.previousCents, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
