import Link from "next/link";
import { ArrowDownUp, CheckCircle2, ChevronRight, Plus, Search } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { getStockBreakdownByProduct } from "@/lib/stock";
import { ci } from "@/lib/search";
import { CatalogueMediaAgent } from "@/components/catalogue-media-agent";

const PAGE_SIZE = 50;

export const metadata = { title: "Catalogue" };

export default async function CataloguePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; status?: string }>;
}) {
  const { q, page: pageParam, status: statusFilter } = await searchParams;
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

  const [products, totalCount, allCount, activeCount, inactiveCount] = await Promise.all([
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

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const link = (overrides: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    const merged = { q: query || undefined, status: statusFilter, page: undefined, ...overrides };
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

  return (
    <div className="flex flex-col gap-5">
      <header className="page-head">
        <div>
          <h1 className="page-title">Catalogue</h1>
          <p className="mt-1 text-sm text-text-muted font-tabular">
            {activeCount} active {activeCount === 1 ? "product" : "products"} · {allCount} total
          </p>
        </div>
        <div className="flex items-center gap-2">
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

      {/* Single tidy toolbar matching Stitch Catalogue layout */}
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
                  active ? "bg-surface text-ink shadow-2xs" : "text-text-muted hover:text-ink"
                }`}
              >
                {f.label} <span className="ml-0.5 text-[11px] opacity-70">({f.count})</span>
              </Link>
            );
          })}
        </nav>

        <form action="/catalogue" className="relative w-full sm:w-72">
          {statusFilter && <input type="hidden" name="status" value={statusFilter} />}
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
          />
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder="Search product name or SKU..."
            aria-label="Search products by name or SKU"
            className="input h-9 w-full pl-9 text-sm"
          />
        </form>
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
      ) : (
        <>
          {/* Mobile rows */}
          <ul className="card divide-y divide-line overflow-hidden md:hidden">
            {products.map((p) => {
              const stock = stockMap.get(p.id)?.available ?? 0;
              const variant = p.variantAttributes as Record<string, string> | null;
              const thumbnail = p.images[0];
              return (
                <li key={p.id}>
                  <Link href={`/catalogue/${p.id}`} className="mrow">
                    {thumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element -- tenant-private, authenticated route
                      <img
                        src={`/api/product-images/${thumbnail.id}`}
                        alt=""
                        className="h-11 w-11 shrink-0 rounded-lg border border-line object-cover"
                      />
                    ) : (
                      <Avatar name={p.name} size="thumb" shape="tile" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate font-medium ${p.active ? "text-ink" : "text-text-muted"}`}>
                        {p.name}
                      </span>
                      <span className="block truncate text-xs text-text-muted">
                        {variant ? Object.values(variant).join(" / ") : p.sku}
                        {!p.active && " · Inactive"}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className="font-tabular font-semibold text-ink">
                        {formatMoney(p.priceCents, p.currency)}
                      </span>
                      <span
                        className={`font-tabular text-xs ${
                          stock <= 0
                            ? "font-semibold text-status-attention-fg"
                            : stock <= 5
                              ? "font-semibold text-status-progress-fg"
                              : "text-text-muted"
                        }`}
                      >
                        {stock <= 0 ? "Out of stock" : `${stock} left`}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>

          {/* Desktop 5-column spacious table */}
          <div className="card hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  <th className="py-3.5 pl-5 pr-4">Product</th>
                  <th className="py-3.5 pr-4 text-right">Wholesale Price</th>
                  <th className="py-3.5 pr-4">Stock</th>
                  <th className="py-3.5 pr-4">Visual Search</th>
                  <th className="py-3.5 pl-4 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {products.map((p) => {
                  const stock = stockMap.get(p.id)?.available ?? 0;
                  const variant = p.variantAttributes as Record<string, string> | null;
                  const thumbnail = p.images[0];
                  const isIndexed = Boolean(thumbnail && thumbnail.embedding.length > 0);
                  return (
                    <tr key={p.id} className="transition-colors hover:bg-paper/60">
                      <td className="py-3.5 pl-5 pr-4">
                        <Link href={`/catalogue/${p.id}`} className="group flex items-center gap-3.5">
                          {thumbnail ? (
                            // eslint-disable-next-line @next/next/no-img-element -- tenant-private, authenticated route
                            <img
                              src={`/api/product-images/${thumbnail.id}`}
                              alt=""
                              className="h-11 w-11 shrink-0 rounded-xl border border-line object-cover"
                            />
                          ) : (
                            <Avatar name={p.name} size="thumb" shape="tile" />
                          )}
                          <span className="min-w-0">
                            <span
                              className={`block truncate font-semibold underline-offset-4 group-hover:text-accent group-hover:underline ${
                                p.active ? "text-ink" : "text-text-muted"
                              }`}
                            >
                              {p.name}
                            </span>
                            <span className="mt-0.5 block font-mono text-xs text-text-muted">
                              SKU: {p.sku}
                              {variant ? ` · ${Object.values(variant).join(" / ")}` : ""}
                              {!p.active ? " · Inactive" : ""}
                            </span>
                          </span>
                        </Link>
                      </td>

                      <td className="whitespace-nowrap py-3.5 pr-4 text-right">
                        <p className="font-tabular font-semibold text-ink">
                          {formatMoney(p.priceCents, p.currency)}
                        </p>
                        <p className="mt-0.5 text-xs text-text-muted">MOQ {p.moq}</p>
                      </td>

                      <td className="whitespace-nowrap py-3.5 pr-4">
                        {stock <= 0 ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-status-attention-bg px-2.5 py-0.5 text-xs font-semibold text-status-attention-fg">
                            <span className="h-1.5 w-1.5 rounded-full bg-current" />
                            Out of stock
                          </span>
                        ) : stock <= 5 ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-status-progress-bg px-2.5 py-0.5 text-xs font-semibold text-status-progress-fg">
                            <span className="h-1.5 w-1.5 rounded-full bg-current" />
                            {stock} left · Low
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent">
                            <span className="h-1.5 w-1.5 rounded-full bg-current" />
                            {stock} avail.
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap py-3.5 pr-4">
                        {isIndexed ? (
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-status-done-bg px-2 py-0.5 text-xs font-semibold text-status-done-fg">
                            <CheckCircle2 size={12} />
                            Indexed
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-md bg-paper px-2 py-0.5 text-xs font-medium text-text-muted">
                            {thumbnail ? "Pending index" : "No photo"}
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap py-3.5 pl-4 pr-5 text-right">
                        <Link
                          href={`/catalogue/${p.id}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-text-muted transition-colors hover:text-ink"
                        >
                          Edit
                          <ChevronRight size={14} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-sm text-text-muted">
              <span>
                Page {page} of {totalPages} · {totalCount} products
              </span>
              <div className="flex gap-3">
                {page > 1 && (
                  <Link href={pageLink(page - 1)} className="link">
                    Previous
                  </Link>
                )}
                {page < totalPages && (
                  <Link href={pageLink(page + 1)} className="link">
                    Next
                  </Link>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
