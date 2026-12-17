"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Banknote,
  Bookmark,
  CalendarDays,
  Clock3,
  Download,
  Package,
  ShoppingBag,
  Wallet,
  X,
} from "lucide-react";
import { formatMoney } from "@/lib/format";
import { useSubmitAction } from "@/lib/use-submit-action";
import type { OutstandingRow, SalesReport, StockMovementRow } from "@/lib/reports";
import { deleteReportViewAction, saveReportViewAction, type FormState } from "./actions";
import { STOCK_REASON_LABEL } from "@/lib/stock-reason-labels";

export type ReportTab = "Orders" | "Products" | "Balances now" | "Stock movement";

export type SalesBucket = {
  label: string;
  rangeLabel: string;
  grossCents: number;
  receivedCents: number;
  orderIds: string[];
};

export type ReportOrderRow = {
  id: string;
  reference: string;
  customerId: string;
  customerName: string;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
};

export type ReportDemandRow = {
  productId: string;
  sku: string;
  name: string;
  units: number;
  revenueCents: number;
  orders: number;
  imageId: string | null;
};

export type SavedViewItem = {
  id: string;
  name: string;
  from: string;
  to: string;
};

type Props = {
  periodPreset: "1" | "7" | "30" | "custom";
  from: string;
  to: string;
  todayStr: string;
  sevenDaysAgoStr: string;
  thirtyDaysAgoStr: string;
  rangeLabel: string;
  intervalLabel: string;
  currencySymbol: string;
  sales: SalesReport;
  buckets: SalesBucket[];
  orders: ReportOrderRow[];
  demand: ReportDemandRow[];
  outstanding: OutstandingRow[];
  stockMovements: StockMovementRow[];
  savedViews: SavedViewItem[];
};

const TABS: ReportTab[] = ["Orders", "Products", "Balances now", "Stock movement"];

function SalesOverviewChart({
  data,
  intervalLabel,
  currencySymbol,
  selected,
  onPick,
}: {
  data: SalesBucket[];
  intervalLabel: string;
  currencySymbol: string;
  selected: number | null;
  onPick: (index: number | null) => void;
}) {
  const maxMajor = Math.max(...data.map((b) => b.grossCents / 100), 4);
  const increment = 10 ** Math.floor(Math.log10(maxMajor / 4));
  const tickMajor = Math.max(1, Math.ceil(maxMajor / 4 / increment) * increment);
  const tickCents = tickMajor * 100;
  const hasSales = data.some((b) => b.grossCents > 0);

  return (
    <section className="card padded trend">
      <div className="between">
        <h2>Sales overview</h2>
        <small>{intervalLabel}</small>
      </div>
      <div className="plotKey">
        <span>Collected</span>
        <span>Outstanding</span>
      </div>
      <div className="salesPlot">
        {[4, 3, 2, 1, 0].map((i) => (
          <div className="rule" key={i}>
            <small>
              {i
                ? currencySymbol +
                  Intl.NumberFormat("en", { notation: "compact" }).format(i * tickMajor)
                : `${currencySymbol}0`}
            </small>
          </div>
        ))}
        <div className="bars">
          {data.map((b, i) => (
            <button
              key={`${b.label}-${i}`}
              type="button"
              disabled={!b.grossCents}
              aria-pressed={selected === i}
              aria-label={`${b.label}: ${formatMoney(b.grossCents)} sales, ${formatMoney(b.receivedCents)} collected`}
              onClick={() => onPick(selected === i ? null : i)}
            >
              <span
                className="bar"
                style={{ height: `${Math.min(100, (100 * b.grossCents) / (4 * tickCents))}%` }}
              >
                <span
                  style={{ height: `${Math.min(100, (100 * b.receivedCents) / (b.grossCents || 1))}%` }}
                />
              </span>
              <small>{b.label}</small>
              <span className="plotTip">
                {formatMoney(b.grossCents)} from {b.orderIds.length}{" "}
                {b.orderIds.length === 1 ? "order" : "orders"}
              </span>
            </button>
          ))}
        </div>
        {!hasSales && <p className="noSales">No confirmed orders</p>}
      </div>
    </section>
  );
}

function SavedViewPill({
  view,
  active,
}: {
  view: SavedViewItem;
  active: boolean;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    async () => deleteReportViewAction(view.id),
    { error: null },
  );
  const qs = `from=${view.from}&to=${view.to}`;

  return (
    <span className="savedViewPill" data-active={active ? "true" : undefined}>
      <Link href={`/reports?${qs}`} aria-current={active ? "page" : undefined}>
        {view.name}
      </Link>
      <form action={formAction}>
        <button
          type="submit"
          disabled={pending}
          aria-label={`Remove saved view "${view.name}"`}
          title={state.error ?? "Remove this saved view"}
        >
          <X size={13} />
        </button>
      </form>
    </span>
  );
}

export function ReportsClient({
  periodPreset,
  from,
  to,
  todayStr,
  sevenDaysAgoStr,
  thirtyDaysAgoStr,
  rangeLabel,
  intervalLabel,
  currencySymbol,
  sales,
  buckets,
  orders,
  demand,
  outstanding,
  stockMovements,
  savedViews,
}: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<ReportTab>("Orders");
  const [selectedBucket, setSelectedBucket] = useState<number | null>(null);
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [showCustomRange, setShowCustomRange] = useState(periodPreset === "custom");

  const { state: saveState, pending: savePending, formProps: saveFormProps } = useSubmitAction(
    saveReportViewAction,
    { error: null } as FormState,
    { resetOnSuccess: true },
  );

  const [lastSeenSaveState, setLastSeenSaveState] = useState(saveState);
  if (saveState !== lastSeenSaveState) {
    setLastSeenSaveState(saveState);
    if (saveState.saved && !saveState.error) setShowSaveForm(false);
  }

  const bucket = selectedBucket !== null ? buckets[selectedBucket] ?? null : null;
  const bucketOrderIds = bucket ? new Set(bucket.orderIds) : null;
  const visibleOrders = bucketOrderIds
    ? orders.filter((o) => bucketOrderIds.has(o.id))
    : orders;

  const topProducts = [...demand]
    .sort((a, b) => b.revenueCents - a.revenueCents || b.units - a.units)
    .slice(0, 5);

  const matchingSavedView = savedViews.find((v) => v.from === from && v.to === to);

  const rowCount =
    tab === "Orders"
      ? visibleOrders.length
      : tab === "Products"
        ? demand.length
        : tab === "Balances now"
          ? outstanding.length
          : stockMovements.length;

  const qs = `from=${from}&to=${to}`;
  const exportHref =
    tab === "Orders"
      ? `/api/reports?report=sales&${qs}`
      : tab === "Products"
        ? `/api/reports?report=demand&${qs}`
        : tab === "Balances now"
          ? `/api/reports?report=outstanding`
          : `/api/reports?report=stock&${qs}`;

  function handlePeriodChange(value: string) {
    setSelectedBucket(null);
    if (value === "custom") {
      setShowCustomRange(true);
      return;
    }
    setShowCustomRange(false);
    const nextFrom =
      value === "1" ? todayStr : value === "7" ? sevenDaysAgoStr : thirtyDaysAgoStr;
    router.push(`/reports?from=${nextFrom}&to=${todayStr}`);
  }

  function handleTabChange(next: ReportTab) {
    setSelectedBucket(null);
    setTab(next);
  }

  return (
    <div className="reports">
      <div className="heading between">
        <div>
          <h1>Reports</h1>
          <p>{rangeLabel}</p>
        </div>
        <div className="tools reportTools">
          <label className="btn periodPick">
            <CalendarDays size={17} />
            <select
              aria-label="Report period"
              value={showCustomRange ? "custom" : periodPreset}
              onChange={(e) => handlePeriodChange(e.target.value)}
            >
              <option value="1">Today</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="custom">Custom range</option>
            </select>
          </label>
          <button
            type="button"
            className="btn iconBtn"
            aria-pressed={showSaveForm || Boolean(matchingSavedView)}
            aria-label={matchingSavedView ? "View saved" : "Save view"}
            title={matchingSavedView ? "View saved" : "Save view"}
            onClick={() => setShowSaveForm((prev) => !prev)}
          >
            <Bookmark
              size={17}
              fill={matchingSavedView ? "currentColor" : "none"}
            />
          </button>
          {rowCount > 0 || tab === "Orders" ? (
            <a className="btn primary" href={exportHref}>
              <Download size={17} />
              Export
            </a>
          ) : (
            <button type="button" className="btn primary" disabled>
              <Download size={17} />
              Export
            </button>
          )}
        </div>
      </div>

      {showCustomRange && (
        <form action="/reports" className="card customRangeBar">
          <label>
            From
            <input name="from" type="date" defaultValue={from} />
          </label>
          <label>
            To
            <input name="to" type="date" defaultValue={to} />
          </label>
          <button type="submit" className="btn primary btn-sm">
            Apply
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowCustomRange(false)}
          >
            Close
          </button>
        </form>
      )}

      {showSaveForm && (
        <form {...saveFormProps} className="card saveViewBar">
          <input type="hidden" name="from" value={from} />
          <input type="hidden" name="to" value={to} />
          <input
            type="text"
            name="name"
            autoFocus
            placeholder={`e.g. "${rangeLabel}"`}
            maxLength={60}
          />
          <button type="submit" disabled={savePending} className="btn primary btn-sm">
            {savePending ? "Saving..." : "Save"}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowSaveForm(false)}
          >
            Cancel
          </button>
          {saveState.error && <small className="owed">{saveState.error}</small>}
        </form>
      )}

      {savedViews.length > 0 && (
        <div className="segments savedViews">
          <small>Saved views</small>
          {savedViews.map((v) => (
            <SavedViewPill
              key={v.id}
              view={v}
              active={v.from === from && v.to === to}
            />
          ))}
        </div>
      )}

      <div className="reportMetrics">
        {[
          { Icon: Banknote, label: "Gross sales", value: formatMoney(sales.orderValueCents) },
          { Icon: ShoppingBag, label: "Confirmed orders", value: String(sales.orderCount) },
          { Icon: Wallet, label: "Collected", value: formatMoney(sales.cashReceivedCents) },
          { Icon: Clock3, label: "Outstanding", value: formatMoney(sales.receivablesCents) },
        ].map(({ Icon, label, value }, i) => (
          <section key={label} className="card">
            <span className={`bubble b${i}`}>
              <Icon size={19} />
            </span>
            <div>
              <small>{label}</small>
              <strong>{value}</strong>
            </div>
          </section>
        ))}
      </div>

      <section className="card reportSubMetrics" aria-label="Additional financial breakdown">
        <div>
          <small>Average order value</small>
          <strong>
            {sales.averageOrderValueCents === null
              ? "-"
              : formatMoney(sales.averageOrderValueCents)}
          </strong>
        </div>
        {/* Refund figures only matter once there are refunds; otherwise net cash just repeats Collected. */}
        {sales.refundsPaidCents > 0 && (
          <>
            <div>
              <small>Refunds paid</small>
              <strong>{formatMoney(sales.refundsPaidCents)}</strong>
            </div>
            <div>
              <small>Net cash</small>
              <strong>{formatMoney(sales.netCashCents)}</strong>
            </div>
          </>
        )}
        {sales.refundsOwedCents > 0 && (
          <div>
            <small>Refunds owed now</small>
            <strong className="owed">{formatMoney(sales.refundsOwedCents)}</strong>
          </div>
        )}
        <div>
          <small>Gross margin</small>
          {sales.margin ? (
            <>
              <strong>{formatMoney(sales.margin.marginCents)}</strong>
              <small className="subHint">
                Covers {sales.margin.coveragePercent.toFixed(0)}% of sales
              </small>
            </>
          ) : (
            <small className="subHint">Add product costs to see it</small>
          )}
        </div>
      </section>

      <div className="overview">
        <SalesOverviewChart
          data={buckets}
          intervalLabel={intervalLabel}
          currencySymbol={currencySymbol}
          selected={selectedBucket}
          onPick={(i) => {
            setSelectedBucket(i);
            setTab("Orders");
          }}
        />
        <section className="card padded best">
          <div className="between">
            <h2>Top products</h2>
            <button
              type="button"
              className="link"
              onClick={() => {
                handleTabChange("Products");
                document
                  .getElementById("report-table")
                  ?.scrollIntoView({ block: "nearest" });
              }}
            >
              View all
              <ArrowUpRight size={15} />
            </button>
          </div>
          {topProducts.map((p) => (
            <Link
              className="ranked"
              key={p.productId}
              href={`/catalogue/${p.productId}`}
            >
              {p.imageId ? (
                <img
                  className="goods"
                  src={`/api/product-images/${p.imageId}`}
                  alt={p.name}
                />
              ) : (
                <span className="goods">
                  <Package size={18} />
                </span>
              )}
              <span>
                {p.name}
                <small>
                  {p.units} {p.units === 1 ? "unit" : "units"}
                </small>
              </span>
              <b>{formatMoney(p.revenueCents)}</b>
            </Link>
          ))}
          {!topProducts.length && (
            <p className="empty">No products sold in this period.</p>
          )}
        </section>
      </div>

      <section className="card detailReport" id="report-table">
        <div className="between">
          <div className="segments">
            {TABS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => handleTabChange(t)}
                aria-pressed={tab === t}
              >
                {t}
              </button>
            ))}
          </div>
          {bucket && tab === "Orders" ? (
            <button
              type="button"
              className="link"
              onClick={() => setSelectedBucket(null)}
            >
              {bucket.rangeLabel}
              <X size={14} />
            </button>
          ) : tab === "Balances now" ? (
            <small>All open balances</small>
          ) : null}
        </div>

        <div className="reportScroll">
          {tab === "Orders" && (
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Sales</th>
                  <th>Collected</th>
                  <th>Balance</th>
                </tr>
              </thead>
              <tbody>
                {visibleOrders.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <Link className="link" href={`/orders/${o.id}`}>
                        {o.reference}
                      </Link>
                    </td>
                    <td>
                      <Link className="link" href={`/customers/${o.customerId}`}>
                        {o.customerName}
                      </Link>
                    </td>
                    <td>{formatMoney(o.totalCents)}</td>
                    <td>{formatMoney(o.paidCents)}</td>
                    <td>{formatMoney(o.balanceCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === "Products" && (
            <table>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>SKU</th>
                  <th>Units</th>
                  <th>Orders</th>
                  <th>Order value</th>
                </tr>
              </thead>
              <tbody>
                {demand.map((p) => (
                  <tr key={p.productId}>
                    <td>
                      <Link className="link" href={`/catalogue/${p.productId}`}>
                        {p.name}
                      </Link>
                    </td>
                    <td>{p.sku}</td>
                    <td>{p.units}</td>
                    <td>{p.orders}</td>
                    <td>{formatMoney(p.revenueCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === "Balances now" && (
            <table>
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Phone</th>
                  <th>Owes us</th>
                  <th>We owe</th>
                  <th>Net</th>
                </tr>
              </thead>
              <tbody>
                {outstanding.map((r) => (
                  <tr key={r.customerId}>
                    <td>
                      <Link className="link" href={`/customers/${r.customerId}`}>
                        {r.name}
                      </Link>
                    </td>
                    <td>{r.phone || "-"}</td>
                    <td>{formatMoney(r.owesUsCents)}</td>
                    <td>{formatMoney(r.weOweCents)}</td>
                    <td>{formatMoney(r.netCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === "Stock movement" && (
            <table>
              <thead>
                <tr>
                  <th>Reason</th>
                  <th>Movements</th>
                  <th>Physical change</th>
                  <th>Reserved change</th>
                  <th>Damaged change</th>
                </tr>
              </thead>
              <tbody>
                {stockMovements.map((r) => (
                  <tr key={r.reason}>
                    <td>{STOCK_REASON_LABEL[r.reason] ?? r.reason}</td>
                    <td>{r.movements}</td>
                    <td>{signed(r.physical)}</td>
                    <td>{signed(r.reserved)}</td>
                    <td>{signed(r.damaged)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {!rowCount && (
          <p className="empty">
            {tab === "Balances now"
              ? "Everyone is settled: nobody owes, and nothing is owed."
              : "No records for this view."}
          </p>
        )}
      </section>
    </div>
  );
}

function signed(n: number) {
  return n === 0 ? "-" : n > 0 ? `+${n}` : String(n);
}
