import { OrderStatus } from "@prisma/client";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { currencySymbol } from "@/lib/locale";
import {
  dateInput,
  formatRangeLabel,
  getOutstandingBalances,
  getProductDemand,
  getSalesReport,
  getStockMovementSummary,
  parseRange,
} from "@/lib/reports";
import { listReportViews } from "@/lib/report-views";
import { ReportsClient, type ReportOrderRow, type SalesBucket } from "./reports-client";
import "./reports.css";

export const metadata = { title: "Reports" };

const COMMITTED: OrderStatus[] = [
  OrderStatus.CONFIRMED,
  OrderStatus.PAID,
  OrderStatus.PARTIALLY_FULFILLED,
  OrderStatus.FULFILLED,
];

function formatUtcShortDate(d: Date) {
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { from, to } = await searchParams;
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const now = new Date();
  const range = parseRange(from, to, now);
  const fromStr = dateInput(range.from);
  const toStr = dateInput(range.to);

  const todayStr = dateInput(now);
  const sevenDaysAgoStr = dateInput(new Date(now.getTime() - 7 * 86400000));
  const thirtyDaysAgoStr = dateInput(new Date(now.getTime() - 30 * 86400000));

  const periodPreset: "1" | "7" | "30" | "custom" =
    !from && !to
      ? "30"
      : fromStr === todayStr && toStr === todayStr
        ? "1"
        : fromStr === sevenDaysAgoStr && toStr === todayStr
          ? "7"
          : fromStr === thirtyDaysAgoStr && toStr === todayStr
            ? "30"
            : "custom";

  const db = tenantDb(organizationId);

  const [sales, demand, stockMovements, outstanding, savedViews, ordersInPeriod] =
    await Promise.all([
      getSalesReport(organizationId, range),
      getProductDemand(organizationId, range),
      getStockMovementSummary(organizationId, range),
      getOutstandingBalances(organizationId),
      listReportViews(organizationId),
      db.order.findMany({
        where: {
          organizationId,
          confirmedAt: { gte: range.from, lte: range.to },
          status: { in: COMMITTED },
        },
        orderBy: { confirmedAt: "desc" },
        select: {
          id: true,
          reference: true,
          status: true,
          totalCents: true,
          confirmedAt: true,
          customer: { select: { id: true, name: true } },
          payments: { select: { amountCents: true } },
        },
      }),
    ]);

  const topProductIds = demand.slice(0, 10).map((d) => d.productId);
  const productThumbs = topProductIds.length
    ? await db.product.findMany({
        where: { organizationId, id: { in: topProductIds } },
        select: {
          id: true,
          images: {
            take: 1,
            orderBy: { position: "asc" },
            select: { id: true },
          },
        },
      })
    : [];
  const imageByProductId = new Map(
    productThumbs.map((p) => [p.id, p.images[0]?.id ?? null]),
  );

  // Build stacked bar chart buckets over [range.from .. range.to]
  const startDayMs = Date.UTC(
    range.from.getUTCFullYear(),
    range.from.getUTCMonth(),
    range.from.getUTCDate(),
  );
  const endDayMs = Date.UTC(
    range.to.getUTCFullYear(),
    range.to.getUTCMonth(),
    range.to.getUTCDate(),
  );
  const numDays = Math.max(1, Math.round((endDayMs - startDayMs) / 86400000) + 1);
  const step =
    numDays <= 10 ? 1 : numDays <= 45 ? 5 : Math.ceil(numDays / 8);
  const bucketCount = Math.max(1, Math.ceil(numDays / step));
  const intervalLabel = step === 1 ? "Daily" : `${step}-day intervals`;

  const buckets: SalesBucket[] = Array.from({ length: bucketCount }, (_, i) => {
    const bStart = new Date(startDayMs + i * step * 86400000);
    const bEnd = new Date(
      Math.min(endDayMs, startDayMs + ((i + 1) * step - 1) * 86400000),
    );
    const label = formatUtcShortDate(bStart);
    const rangeLabel =
      step === 1 || bStart.getTime() === bEnd.getTime()
        ? label
        : `${label} - ${formatUtcShortDate(bEnd)}`;
    return {
      label,
      rangeLabel,
      grossCents: 0,
      receivedCents: 0,
      orderIds: [],
    };
  });

  const orderRows: ReportOrderRow[] = ordersInPeriod.map((o) => {
    const paymentSum = o.payments.reduce((s, p) => s + p.amountCents, 0);
    const paidCents =
      o.payments.length > 0
        ? Math.min(o.totalCents, paymentSum)
        : o.status === OrderStatus.CONFIRMED
          ? 0
          : o.totalCents;
    const balanceCents = Math.max(0, o.totalCents - paidCents);

    if (o.confirmedAt) {
      const orderDayMs = Date.UTC(
        o.confirmedAt.getUTCFullYear(),
        o.confirmedAt.getUTCMonth(),
        o.confirmedAt.getUTCDate(),
      );
      const dayIdx = Math.max(
        0,
        Math.min(numDays - 1, Math.floor((orderDayMs - startDayMs) / 86400000)),
      );
      const bucketIdx = Math.min(bucketCount - 1, Math.floor(dayIdx / step));
      const b = buckets[bucketIdx];
      b.grossCents += o.totalCents;
      b.receivedCents += paidCents;
      b.orderIds.push(o.id);
    }

    return {
      id: o.id,
      reference: o.reference,
      customerId: o.customer.id,
      customerName: o.customer.name ?? "Unknown",
      totalCents: o.totalCents,
      paidCents,
      balanceCents,
    };
  });

  return (
    <ReportsClient
      periodPreset={periodPreset}
      from={fromStr}
      to={toStr}
      todayStr={todayStr}
      sevenDaysAgoStr={sevenDaysAgoStr}
      thirtyDaysAgoStr={thirtyDaysAgoStr}
      rangeLabel={formatRangeLabel(range)}
      intervalLabel={intervalLabel}
      currencySymbol={currencySymbol()}
      sales={sales}
      buckets={buckets}
      orders={orderRows}
      demand={demand.map((d) => ({
        ...d,
        imageId: imageByProductId.get(d.productId) ?? null,
      }))}
      outstanding={outstanding}
      stockMovements={stockMovements}
      savedViews={savedViews.map((v) => ({
        id: v.id,
        name: v.name,
        from: v.fromDate.toISOString().slice(0, 10),
        to: v.toDate.toISOString().slice(0, 10),
      }))}
    />
  );
}
