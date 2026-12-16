import Link from "next/link";
import { Check, ArrowLeft } from "lucide-react";
import type { Plan } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { tenantDb } from "@/lib/db";
import { getEntitlementStatus, PLAN_LIMITS, isTrialExpired } from "@/lib/billing";
import { formatMoney, formatDateTime } from "@/lib/format";
import { SubscriptionStatusBadge } from "@/components/status-badge";
import { SubscriptionPaymentButton } from "./subscription-payment-button";
import { ReconciliationPanel } from "./reconciliation-panel";
import "@/components/dispatch/management/management.css";

export const metadata = { title: "Billing" };

export default async function BillingPage() {
  const session = await auth();
  const organizationId = session!.user.organizationId;

  if (session!.user.role !== "OWNER") {
    return (
      <div className="admin">
        <div className="heading between">
          <div>
            <h1>Billing</h1>
            <p>Billing affects the whole team, so only an owner can see it.</p>
          </div>
          <Link href="/dashboard" className="btn">
            <ArrowLeft size={16} />
            Back to dashboard
          </Link>
        </div>
      </div>
    );
  }

  const [org, entitlements, payments] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId } }),
    getEntitlementStatus(organizationId),
    tenantDb(organizationId).subscriptionPayment.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const trialExpired = isTrialExpired(org);
  const limits = PLAN_LIMITS[org.plan];

  const usageRows = [
    {
      label: "Team seats",
      used: entitlements.usage.staffSeats,
      limit: entitlements.limits.staffSeats,
      over: entitlements.overLimit.staffSeats,
    },
    {
      label: "Orders this month",
      used: entitlements.usage.ordersThisPeriod,
      limit: entitlements.limits.ordersPerMonth,
      over: entitlements.overLimit.ordersPerMonth,
    },
    {
      label: "AI replies this month",
      used: entitlements.usage.aiRepliesThisPeriod,
      limit: entitlements.limits.aiRepliesPerMonth,
      over: entitlements.overLimit.aiRepliesPerMonth,
    },
  ];

  const plans = Object.keys(PLAN_LIMITS) as Plan[];

  return (
    <div className="admin">
      <div className="heading between">
        <div>
          <h1>Billing</h1>
          <p>Manage your subscription plan, monthly usage, and Paystack payments.</p>
        </div>
        <Link href="/dashboard" className="btn">
          <ArrowLeft size={16} />
          Back to dashboard
        </Link>
      </div>

      <section className="card padded">
        <div className="between">
          <h2>
            {limits.label} <SubscriptionStatusBadge status={org.subscriptionStatus} />
          </h2>
          <b>{formatMoney(limits.monthlyFeeCents)} / month</b>
        </div>

        {(org.subscriptionStatus === "TRIALING" && org.trialEndsAt) || org.currentPeriodEnd ? (
          <p style={{ marginTop: 8 }}>
            {org.subscriptionStatus === "TRIALING" && org.trialEndsAt && (
              <span className={trialExpired ? "owed" : undefined}>
                {trialExpired ? "Trial ended" : "Trial ends"} {formatDateTime(org.trialEndsAt)}
              </span>
            )}
            {org.subscriptionStatus === "TRIALING" && org.trialEndsAt && org.currentPeriodEnd ? " · " : ""}
            {org.currentPeriodEnd && <span>Paid through {formatDateTime(org.currentPeriodEnd)}</span>}
          </p>
        ) : null}

        {(trialExpired || org.subscriptionStatus === "PAST_DUE") && (
          <div className="seatInfo" style={{ marginTop: 14, background: "#fff3df" }}>
            <b className="owed">
              {trialExpired ? "Your trial has ended." : "Your subscription payment is past due."}
            </b>
            <small>Pay below to keep using everything without interruption.</small>
          </div>
        )}

        <div className="usage">
          {usageRows.map((row) => (
            <div key={row.label}>
              <div className="between">
                <b>{row.label}</b>
                <small>
                  {row.used.toLocaleString()} / {row.limit.toLocaleString()}
                </small>
              </div>
              <progress value={row.used} max={row.limit} />
              {row.over && <small className="owed">Above plan allowance (never blocked)</small>}
            </div>
          ))}
        </div>

        <SubscriptionPaymentButton currentPlan={org.plan} />
      </section>

      <div className="planGrid" style={{ marginTop: 22 }}>
        {plans.map((p) => {
          const item = PLAN_LIMITS[p];
          const isCurrent = org.plan === p;
          return (
            <section className={"card padded" + (isCurrent ? " selected" : "")} key={p}>
              <h2>{item.label}</h2>
              <h3>
                {formatMoney(item.monthlyFeeCents)} <small>per month</small>
              </h3>
              <p>
                <Check size={16} />
                {item.staffSeats} seats
              </p>
              <p>
                <Check size={16} />
                {item.ordersPerMonth.toLocaleString()} orders
              </p>
              <p>
                <Check size={16} />
                {item.aiRepliesPerMonth.toLocaleString()} AI replies
              </p>
              <div className="btn" style={{ pointerEvents: "none", opacity: isCurrent ? 0.65 : 0.85 }}>
                {isCurrent ? "Current plan" : `${item.label} tier`}
              </div>
            </section>
          );
        })}
      </div>

      <section className="card padded paymentLog">
        <div className="between">
          <h2>Subscription payments</h2>
        </div>
        <p>Payment history recorded for this workspace. Use Compare charges for a read-only Paystack check.</p>

        {payments.length === 0 ? (
          <p className="empty">No subscription payments recorded yet.</p>
        ) : (
          <div>
            {payments.map((p) => (
              <div className="paymentLine" key={p.id}>
                <span>
                  <b>{PLAN_LIMITS[p.plan].label}</b>
                  <small>{formatDateTime(p.createdAt)}</small>
                </span>
                <span>
                  {formatDateTime(p.periodStart)} to {formatDateTime(p.periodEnd)}
                </span>
                <b>{formatMoney(p.amountCents, p.currency)}</b>
                <span className="matched">Paid</span>
              </div>
            ))}
          </div>
        )}

        <div style={{ marginTop: 20, paddingTop: 20, borderTop: "1px solid var(--line)" }}>
          <ReconciliationPanel />
        </div>
      </section>
    </div>
  );
}
