import Link from "next/link";
import { ArrowDownUp, CheckCircle2, LayoutGrid, List, Plus, Search, Store } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { getStockBreakdownByProduct } from "@/lib/stock";
import { ci } from "@/lib/search";
import { CatalogueMediaAgent } from "@/components/catalogue-media-agent";
import "./catalogue.css";

const PAGE_SIZE = 50;

export const metadata = { title: "Catalogue" };

export default async function CataloguePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; status?: string; view?: string }>;
}) {
  const { q, page: pageParam, status: statusFilter, view } = await searchParams;
  const isList = view === "list";
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const db = tenantDb(organizationId);

  const query = q?.trim() ?? "";
  const page = Math.max(1, Number(pageParam) || 1);

  const where = {
    organizationId,
    ...(statusFilter === "active" ? { active: true } : statusFilter === "inactive" ? { active: false } : {}),
    ...(query
      ? {
          OR: [{ name: ci(query) }, { sku: ci(query) }],
        }
      : {}),
  };

  const [org, products, totalCount, allCount, activeCount, inactiveCount] = await Promise.all([
    db.organization.findUnique({ where: { id: organizationId }, select: { slug: true } }),
    db.product.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        images: {
          orderBy: { position: "asc" },
          take: 1,
          select: { id: true, embedding: true },
        },
      },
    }),
    db.product.count({ where }),
    db.product.count({ where: { organizationId } }),
    db.product.count({ where: { organizationId, active: true } }),
    db.product.count({ where: { organizationId, active: false } }),
  ]);

  const stockMap = await getStockBreakdownByProduct(
    organizationId,
    { productIds: products.map((p) => p.id) },
    db,
  );

  const totalUnits = [...stockMap.values()].reduce((sum, s) => sum + Math.max(0, s.available), 0);
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const link = (overrides: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    const merged = {
      q: query || undefined,
      status: statusFilter,
      view: isList ? "list" : undefined,
      page: undefined,
      ...overrides,
    };
    for (const [key, value] of Object.entries(merged)) if (value) next.set(key, value);
    const qs = next.toString();
    return qs ? `/catalogue?${qs}` : "/catalogue";
  };
  const pageLink = (p: number) => link({ page: String(p) });

  const tabs = [
    { label: "All", value: undefined, count: allCount },
    { label: "Active", value: "active", count: activeCount },
    { label: "Inactive", value: "inactive", count: inactiveCount },
  ];

  const stockBadge = (active: boolean, stock: number) => {
    if (!active) {
      return (
        <span className="stockLabel off">
          <i />
          Off
        </span>
      );
    }
    if (stock <= 0) {
      return (
        <span className="stockLabel zero">
          <i />
          Out
        </span>
      );
    }
    if (stock <= 5) {
      return (
        <span className="stockLabel few">
          <i />
          {stock} left
        </span>
      );
    }
    return (
      <span className="stockLabel">
        <i />
        {stock} left
      </span>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <header className="page-head">
        <div>
          <h1 className="page-title">Catalogue</h1>
          <p className="mt-1 text-sm text-text-muted font-tabular">
            {activeCount} active {activeCount === 1 ? "product" : "products"} · {totalUnits} units available
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {org?.slug && (
            <Link href={`/chat/${org.slug}`} className="btn btn-secondary">
              <Store size={15} />
              View store
            </Link>
          )}
          <details className="relative hidden sm:block">
            <summary className="btn btn-secondary list-none [&::-webkit-details-marker]:hidden">
              <ArrowDownUp size={15} />
              CSV
            </summary>
            <div className="absolute right-0 z-10 mt-1.5 flex w-44 flex-col rounded-xl border border-line bg-surface p-1 text-sm shadow-pop">
              <Link href="/catalogue/import" className="rounded-lg px-3 py-2 hover:bg-paper">
                Import products
              </Link>
              <a href="/api/catalogue/export" className="rounded-lg px-3 py-2 hover:bg-paper">
                Export products
              </a>
            </div>
          </details>
          <Link href="/catalogue/new" className="btn btn-primary">
            <Plus size={16} strokeWidth={2.4} />
            New product
          </Link>
        </div>
      </header>

      <CatalogueMediaAgent />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <nav
          aria-label="Filter by status"
          className="flex items-center gap-1 self-start overflow-x-auto rounded-xl border border-line bg-paper p-1"
        >
          {tabs.map((f) => {
            const active = statusFilter === f.value;
            return (
              <Link
                key={f.label}
                href={link({ status: f.value, page: undefined })}
                aria-current={active ? "true" : undefined}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active ? "bg-[#e5eaff] text-ink shadow-2xs" : "text-text-muted hover:text-ink"
                }`}
              >
                {f.label} <span className="ml-0.5 text-[11px] opacity-75">({f.count})</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <form action="/catalogue" className="relative flex-1 sm:w-64 sm:flex-none">
            {statusFilter && <input type="hidden" name="status" value={statusFilter} />}
            {isList && <input type="hidden" name="view" value="list" />}
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
            />
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Search name or SKU..."
              aria-label="Search products by name or SKU"
              className="input h-[39px] w-full pl-9 text-sm"
            />
          </form>

          <div
            className="flex items-center gap-0.5 rounded-[10px] border border-line bg-surface p-[3px]"
            role="group"
            aria-label="View mode"
          >
            <Link
              href={link({ view: undefined })}
              aria-label="Grid view"
              aria-current={!isList ? "true" : undefined}
              className={`grid h-[31px] w-[33px] place-items-center rounded-[7px] transition-colors ${
                !isList ? "bg-[#edf0ff] text-accent" : "text-text-muted hover:text-ink"
              }`}
            >
              <LayoutGrid size={15} />
            </Link>
            <Link
              href={link({ view: "list" })}
              aria-label="List view"
              aria-current={isList ? "true" : undefined}
              className={`grid h-[31px] w-[33px] place-items-center rounded-[7px] transition-colors ${
                isList ? "bg-[#edf0ff] text-accent" : "text-text-muted hover:text-ink"
              }`}
            >
              <List size={15} />
            </Link>
          </div>
        </div>
      </div>

      {products.length === 0 ? (
        <p className="empty">
          {query ? (
            `No products match "${query}".`
          ) : (
            <>
              No products yet.{" "}
              <Link href="/catalogue/new" className="link">
                Add the first one
              </Link>
              .
            </>
          )}
        </p>
      ) : !isList ? (
        <div className="catGrid">
          {products.map((p) => {
            const stock = stockMap.get(p.id)?.available ?? 0;
            const variant = p.variantAttributes as Record<string, string> | null;
            const thumbnail = p.images[0];
            const isIndexed = Boolean(thumbnail && thumbnail.embedding.length > 0);
            const variantLine = variant ? Object.values(variant).join(" / ") : `MOQ ${p.moq}`;
            return (
              <Link key={p.id} href={`/catalogue/${p.id}`} className="catTile group">
                <span className="catPhoto relative">
                  {thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element -- tenant-private, authenticated route
                    <img src={`/api/product-images/${thumbnail.id}`} alt="" />
                  ) : (
                    <Avatar name={p.name} size="lg" shape="tile" />
                  )}
                  {isIndexed && (
                    <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-surface/95 px-2 py-0.5 text-[11px] font-semibold text-status-success-fg shadow-2xs">
                      <CheckCircle2 size={11} />
                      Indexed
                    </span>
                  )}
                </span>

                <span className="catName">
                  <strong className="group-hover:text-accent">{p.name}</strong>
                  <small>
                    {p.sku} · {variantLine}
                  </small>
                </span>

                <span className="catBottom w-full">
                  <b>{formatMoney(p.priceCents, p.currency)}</b>
                  {stockBadge(p.active, stock)}
                </span>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="catList">
          {products.map((p) => {
            const stock = stockMap.get(p.id)?.available ?? 0;
            const variant = p.variantAttributes as Record<string, string> | null;
            const thumbnail = p.images[0];
            const variantLine = variant ? Object.values(variant).join(" / ") : `MOQ ${p.moq}`;
            return (
              <Link key={p.id} href={`/catalogue/${p.id}`} className="catEntry">
                <span className="catPhoto">
                  {thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element -- tenant-private, authenticated route
                    <img src={`/api/product-images/${thumbnail.id}`} alt="" />
                  ) : (
                    <Avatar name={p.name} size="thumb" shape="tile" />
                  )}
                </span>

                <span className="catName min-w-0 flex-1">
                  <strong>{p.name}</strong>
                  <small>
                    {p.sku} · {variantLine}
                  </small>
                </span>

                <span className="catBottom">
                  <b>{formatMoney(p.priceCents, p.currency)}</b>
                  {stockBadge(p.active, stock)}
                </span>
              </Link>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2 text-sm text-text-muted">
          <span className="font-tabular">
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            {page > 1 && (
              <Link href={pageLink(page - 1)} className="btn btn-secondary btn-sm">
                Previous
              </Link>
            )}
            {page < totalPages && (
              <Link href={pageLink(page + 1)} className="btn btn-secondary btn-sm">
                Next
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
