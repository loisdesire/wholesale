"use client";

import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, CalendarDays, ChevronDown } from "lucide-react";
import { formatMoney } from "@/lib/format";
import type { SalesPeriodSeries } from "@/lib/dashboard-sales";

function buildSmoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return "";
  return coords
    .map((pt, i) => {
      if (i === 0) return `M0 ${pt.y}`;
      const prev = coords[i - 1];
      const cx1 = prev.x + (pt.x - prev.x) * 0.47;
      const cx2 = prev.x + (pt.x - prev.x) * 0.53;
      return `C ${cx1} ${prev.y},${cx2} ${pt.y},${pt.x} ${pt.y}`;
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
        y: 150 - (v / ceiling) * 145,
      }));
    return {
      curCoords: toCoords(active.points.map((p) => p.currentCents)),
      prevCoords: toCoords(active.points.map((p) => p.previousCents)),
      maxVal: ceiling,
    };
  }, [active]);

  const curPath = buildSmoothPath(curCoords);
  const prevPath = buildSmoothPath(prevCoords);
  const areaPath = curPath ? `${curPath} L600 150 L0 150Z` : "";
  const activeIdx = hoverIdx ?? active.points.length - 1;
  const activePt = active.points[activeIdx];
  const activeCoord = curCoords[activeIdx];

  return (
    <section className="card sales">
      <div className="between">
        <h2>Total sales</h2>
        <label className="select">
          <CalendarDays size={15} />
          {active.label}
          <ChevronDown size={14} />
          <select
            aria-label="Sales period"
            value={selectedKey}
            onChange={(e) => {
              setSelectedKey(e.target.value as "7d" | "30d" | "90d");
              setHoverIdx(null);
            }}
          >
            {periods.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="value">
        {formatMoney(active.totalCents, currency)}{" "}
        {active.growthPct !== null && (
          <span className={`growth ${active.growthPct < 0 ? "down" : ""}`}>
            {active.growthPct >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
            {Math.abs(active.growthPct)}%
          </span>
        )}
      </div>

      <div className="legend">
        <i />
        This period
        <i />
        Previous period ({formatMoney(active.prevTotalCents, currency)})
      </div>

      <div
        className="plot"
        onPointerLeave={() => setHoverIdx(null)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const ratio = (e.clientX - r.left) / Math.max(1, r.width);
          setHoverIdx(
            Math.min(
              active.points.length - 1,
              Math.max(0, Math.round(ratio * Math.max(1, active.points.length - 1))),
            ),
          );
        }}
      >
        {[1, 2 / 3, 1 / 3, 0].map((frac) => (
          <div className="gridline" key={frac} style={{ top: `${(1 - frac) * 100}%` }}>
            <span>{compactAxisLabel(Math.round(maxVal * frac), currency)}</span>
          </div>
        ))}

        <svg viewBox="0 0 600 150" preserveAspectRatio="none">
          <defs>
            <linearGradient id="wash" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#375aff" stopOpacity=".23" />
              <stop offset="1" stopColor="#375aff" stopOpacity=".01" />
            </linearGradient>
          </defs>
          {areaPath && <path d={areaPath} fill="url(#wash)" />}
          {prevPath && (
            <path
              d={prevPath}
              stroke="#bbc1d2"
              strokeDasharray="5 6"
              strokeWidth="2"
              fill="none"
            />
          )}
          {curPath && (
            <path
              d={curPath}
              stroke="var(--blue)"
              strokeWidth="3"
              vectorEffect="non-scaling-stroke"
              fill="none"
            />
          )}
        </svg>

        <div className="days">
          {active.points.map((pt, i) => (
            <span
              style={{ left: `${(i * 100) / Math.max(1, active.points.length - 1)}%` }}
              key={i}
            >
              {pt.label}
            </span>
          ))}
        </div>

        {activeCoord && activePt && (
          <div
            className="dot"
            style={{
              left: `${(activeCoord.x / 600) * 100}%`,
              top: `${(activeCoord.y / 150) * 100}%`,
            }}
          >
            {hoverIdx !== null && (
              <b style={{ left: activeIdx >= active.points.length - 1 ? "-60px" : "-30px" }}>
                {formatMoney(activePt.currentCents, currency)}
              </b>
            )}
          </div>
        )}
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
