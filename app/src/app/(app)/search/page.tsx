import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { auth } from "@/lib/auth";
import { searchEverything } from "@/lib/search";
import { formatMoney } from "@/lib/format";
import { OrderStatusBadge, ReturnStatusBadge } from "@/components/status-badge";
import "@/components/dispatch/preferences/preferences.css";

export const metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const query = q?.trim() ?? "";
  const results = await searchEverything(organizationId, query);
  const total =
    results.orders.length + results.customers.length + results.products.length + results.returns.length;

  return (
    <div className="searchPage">
      <div className="between heading">
        <div>
          <h1>Search</h1>
          <p>Find orders, customers, products and returns.</p>
        </div>
      </div>

      <form action="/search" className="card searchBar">
        <Search size={18} />
        <input
          name="q"
          type="search"
          defaultValue={query}
          autoFocus
          placeholder="Order ref, name, phone, SKU..."
          aria-label="Search"
        />
        <button type="submit" className="btn primary">
          Search
        </button>
      </form>

      {query.length > 0 && query.length < 2 && <p>Type at least two characters.</p>}
      {query.length >= 2 && total === 0 && (
        <p className="empty">Nothing matches &ldquo;{query}&rdquo;.</p>
      )}

      {results.orders.length > 0 && (
        <Group title="Orders" seeAll={`/orders?q=${encodeURIComponent(query)}`}>
          {results.orders.map((o) => (
            <Link key={o.id} href={`/orders/${o.id}`} className="searchRow">
              <span className="searchRowMain">
                <strong style={{ fontFamily: "ui-monospace, monospace" }}>{o.reference}</strong>
                <OrderStatusBadge status={o.status} />
                <small>{o.customer.name ?? o.customer.phone}</small>
              </span>
              <span className="font-tabular" style={{ color: "var(--muted)" }}>
                {formatMoney(o.totalCents, o.currency)}
              </span>
            </Link>
          ))}
        </Group>
      )}

      {results.customers.length > 0 && (
        <Group title="Customers" seeAll={`/customers?q=${encodeURIComponent(query)}`}>
          {results.customers.map((c) => (
            <Link key={c.id} href={`/customers/${c.id}`} className="searchRow">
              <span className="searchRowMain">
                <Avatar name={c.name ?? c.phone} size="sm" />
                <strong>{c.name ?? "Unnamed"}</strong>
              </span>
              <span className="font-tabular" style={{ color: "var(--muted)" }}>
                {c.phone}
              </span>
            </Link>
          ))}
        </Group>
      )}

      {results.products.length > 0 && (
        <Group title="Products" seeAll={`/catalogue?q=${encodeURIComponent(query)}`}>
          {results.products.map((p) => (
            <Link key={p.id} href={`/catalogue/${p.id}`} className="searchRow">
              <strong>{p.name}</strong>
              <small style={{ fontFamily: "ui-monospace, monospace" }}>{p.sku}</small>
            </Link>
          ))}
        </Group>
      )}

      {results.returns.length > 0 && (
        <Group title="Returns & refunds">
          {results.returns.map((r) => (
            <Link key={r.id} href={`/orders/${r.orderId}`} className="searchRow">
              <span className="searchRowMain">
                <strong style={{ fontFamily: "ui-monospace, monospace" }}>{r.reference}</strong>
                <ReturnStatusBadge status={r.status} />
                <small>
                  {r.customer.name ?? r.customer.phone} · {r.order.reference}
                </small>
              </span>
              <span className="font-tabular" style={{ color: "var(--muted)" }}>
                {formatMoney(r.refundCents, r.order.currency)}
              </span>
            </Link>
          ))}
        </Group>
      )}
    </div>
  );
}

function Group({ title, seeAll, children }: { title: string; seeAll?: string; children: React.ReactNode }) {
  return (
    <section className="card searchGroup">
      <div className="between searchGroupHead">
        <h2>{title}</h2>
        {seeAll && (
          <Link href={seeAll} className="link">
            See all
            <ArrowRight size={14} />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
