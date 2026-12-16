import type { Plan } from "@prisma/client";

export const PLAN_LIMITS: Record<
  Plan,
  { label: string; monthlyFeeCents: number; staffSeats: number; ordersPerMonth: number; aiRepliesPerMonth: number }
> = {
  STARTER: { label: "Starter", monthlyFeeCents: 1_500_000, staffSeats: 2, ordersPerMonth: 100, aiRepliesPerMonth: 300 },
  GROWTH: { label: "Growth", monthlyFeeCents: 3_500_000, staffSeats: 5, ordersPerMonth: 500, aiRepliesPerMonth: 1_500 },
  SCALE: { label: "Scale", monthlyFeeCents: 7_500_000, staffSeats: 20, ordersPerMonth: 2_000, aiRepliesPerMonth: 6_000 },
};
