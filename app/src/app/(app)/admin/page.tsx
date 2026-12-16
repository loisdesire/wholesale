import Link from "next/link";
import { Building2, ShoppingBag, Users, Sparkles, ShieldAlert, ArrowLeft } from "lucide-react";
import { auth } from "@/lib/auth";
import { getPlatformOverview } from "@/lib/platform-admin";
import { AdminTable } from "./admin-table";
import "@/components/dispatch/management/management.css";

export const metadata = { title: "Platform admin" };

export default async function PlatformAdminPage() {
  const session = await auth();

  if (!session?.user?.isPlatformAdmin) {
    return (
      <div className="admin" style={{ maxWidth: 460, margin: "48px auto" }}>
        <section className="card padded" style={{ textAlign: "center" }}>
          <ShieldAlert size={28} style={{ margin: "0 auto 12px", color: "#ab6206" }} />
          <h1 style={{ justifyContent: "center", fontSize: 22 }}>Platform admins only</h1>
          <p style={{ marginTop: 8 }}>Your account does not have operator access.</p>
          <div style={{ marginTop: 20, display: "flex", justifyContent: "center" }}>
            <Link href="/dashboard" className="btn primary">
              <ArrowLeft size={16} />
              Back to dashboard
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const overview = await getPlatformOverview();

  const totalTenants = overview.length;
  const activeTenants = overview.filter((o) => o.subscriptionStatus === "ACTIVE").length;
  const trialingTenants = overview.filter((o) => o.subscriptionStatus === "TRIALING").length;
  const pastDueTenants = overview.filter((o) => o.subscriptionStatus === "PAST_DUE").length;

  const totalMonthlyOrders = overview.reduce((acc, o) => acc + o.ordersThisPeriod, 0);
  const totalStaffSeats = overview.reduce((acc, o) => acc + o.staffSeats, 0);
  const totalAiReplies = overview.reduce((acc, o) => acc + o.aiRepliesThisPeriod, 0);

  const stats = [
    {
      icon: Building2,
      bubbleClass: "bubble",
      label: "Tenants",
      value: String(totalTenants),
      note: `${activeTenants} active · ${trialingTenants} trialing${pastDueTenants > 0 ? ` · ${pastDueTenants} past due` : ""}`,
    },
    {
      icon: ShoppingBag,
      bubbleClass: "bubble b1",
      label: "Orders this month",
      value: totalMonthlyOrders.toLocaleString(),
      note: "All tenants",
    },
    {
      icon: Users,
      bubbleClass: "bubble b2",
      label: "Staff seats",
      value: String(totalStaffSeats),
      note: "With system access",
    },
    {
      icon: Sparkles,
      bubbleClass: "bubble b3",
      label: "AI replies",
      value: totalAiReplies.toLocaleString(),
      note: "WhatsApp and Telegram",
    },
  ];

  return (
    <div className="admin">
      <div className="heading between">
        <div>
          <h1>Platform admin</h1>
          <p>Every organization. Support actions are logged in that tenant&apos;s audit trail.</p>
        </div>
      </div>

      <div className="deskStats cols4 card">
        <svg viewBox="0 0 400 126" preserveAspectRatio="none" aria-hidden="true">
          {Array.from({ length: 22 }, (_, i) => (
            <path
              key={i}
              d={`M0 ${150 + i * 4} C130 ${-120 + i * 7} 215 ${270 - i * 4} 420 ${-45 + i * 5}`}
              fill="none"
              stroke="#8495ff"
              strokeWidth="1"
            />
          ))}
        </svg>
        {stats.map((st) => {
          const Icon = st.icon;
          return (
            <div key={st.label} className="statCell">
              <span className={st.bubbleClass}>
                <Icon size={21} />
              </span>
              <span>
                <small>{st.label}</small>
                <strong>{st.value}</strong>
                <small style={{ marginTop: 2 }}>{st.note}</small>
              </span>
            </div>
          );
        })}
      </div>

      <section className="card padded">
        <h2>Organizations</h2>
        <AdminTable overview={overview} />
      </section>

      <small style={{ marginTop: 14 }}>
        Operators cannot see customer records, stock, or messages from here.
      </small>
    </div>
  );
}
