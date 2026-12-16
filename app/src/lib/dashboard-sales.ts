import { tenantDb } from "@/lib/db";

export type SalesPoint = {
  label: string;
  currentCents: number;
  previousCents: number;
};

export type SalesPeriodSeries = {
  key: "7d" | "30d" | "90d";
  label: string;
  totalCents: number;
  prevTotalCents: number;
  growthPct: number | null;
  points: SalesPoint[];
};

const PERIODS: Array<{ key: "7d" | "30d" | "90d"; label: string; days: number }> = [
  { key: "7d", label: "Last 7 days", days: 7 },
  { key: "30d", label: "Last 30 days", days: 30 },
  { key: "90d", label: "Last 90 days", days: 90 },
];

const BUCKET_COUNT = 7;

function formatBucketLabel(date: Date, days: number): string {
  if (days <= 7) {
    return new Intl.DateTimeFormat("en", { weekday: "short" }).format(date);
  }
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(date);
}

/**
 * Aggregates real committed sales (non-draft, non-cancelled orders) into 7-bucket
 * current and previous comparison series for 7, 30, and 90 days. Never fabricates history.
 */
export async function getDashboardSalesSeries(
  organizationId: string,
  db = tenantDb(organizationId),
): Promise<SalesPeriodSeries[]> {
  const now = new Date();
  const endMs = now.getTime();
  const maxDays = 180;
  const since = new Date(endMs - maxDays * 86_400_000);

  const orders = await db.order.findMany({
    where: {
      organizationId,
      status: { notIn: ["DRAFT", "CANCELLED"] },
      createdAt: { gte: since },
    },
    select: { createdAt: true, totalCents: true },
  });

  return PERIODS.map(({ key, label, days }) => {
    const periodMs = days * 86_400_000;
    const curStart = endMs - periodMs;
    const prevStart = curStart - periodMs;
    const bucketMs = periodMs / BUCKET_COUNT;

    const currentBuckets = new Array<number>(BUCKET_COUNT).fill(0);
    const previousBuckets = new Array<number>(BUCKET_COUNT).fill(0);
    let totalCents = 0;
    let prevTotalCents = 0;

    for (const o of orders) {
      const t = o.createdAt.getTime();
      if (t >= curStart && t <= endMs) {
        totalCents += o.totalCents;
        const idx = Math.min(BUCKET_COUNT - 1, Math.max(0, Math.floor((t - curStart) / bucketMs)));
        currentBuckets[idx] += o.totalCents;
      } else if (t >= prevStart && t < curStart) {
        prevTotalCents += o.totalCents;
        const idx = Math.min(BUCKET_COUNT - 1, Math.max(0, Math.floor((t - prevStart) / bucketMs)));
        previousBuckets[idx] += o.totalCents;
      }
    }

    const points: SalesPoint[] = currentBuckets.map((cur, i) => {
      const bucketEnd = new Date(curStart + (i + 1) * bucketMs);
      return {
        label: formatBucketLabel(bucketEnd, days),
        currentCents: cur,
        previousCents: previousBuckets[i],
      };
    });

    const growthPct =
      prevTotalCents > 0 ? Math.round(((totalCents - prevTotalCents) / prevTotalCents) * 1000) / 10 : null;

    return {
      key,
      label,
      totalCents,
      prevTotalCents,
      growthPct,
      points,
    };
  });
}
