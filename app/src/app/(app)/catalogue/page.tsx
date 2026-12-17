import Link from "next/link";
import {
  ArrowUpDown,
  ChevronRight,
  LayoutGrid,
  List,
  Plus,
  Search,
  Store,
} from "lucide-react";
import { Avatar } from "@/components/avatar";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { getStockBreakdownByProduct } from "@/lib/stock";
import { ci } from "@/lib/search";
import { CatalogueMediaAgent } from "@/components/catalogue-media-agent";
import { CatalogueSortSelect } from "@/components/dispatch/catalogue/sort-select";
import "./catalogue.css";

const PAGE_SIZE = 50;
const LOW_STOCK_THRESHOLD = 8;

export const metadata = { title: "Catalogue" };

export default async function CataloguePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; status?: string; view?: string; sort?: string }>;
}) {
  const { q, page: pageParam, status: statusFilter, view, sort: sortParam } = await searchParams;
  const isList = view === "list";
  const sort = ["Featured", "Name", "Lowest stock", "Newest"].includes(sortParam ?? "")
    ? sortParam!
    : "Featured";
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const db = tenantDb(organizationId);

  const query = q?.trim() ?? "";
  const page = Math.max(1, Number(pageParam) || 1);

  const where = {
    organizationId,
    ...(statusFilter === "active" || statusFilter === "low"
      ? { active: true }
      : statusFilter === "inactive"
        ? { active: false }
        : {}),
    ...(query
      ? {
          OR: [{ name: ci(query) }, { sku: ci(query) }],
        }
      : {}),
  };

  const [org, allMeta, matchingProducts, stockMap] = await Promise.all([
    db.organization.findUnique({ where: { id: organizationId }, select: { slug: true } }),
    db.product.findMany({
      where: { organizationId },
      select: { id: true, active: true },
    }),
    db.product.findMany({
      where,
      orderBy:
        sort === "Newest"
          ? { createdAt: "desc" }
          : sort === "Name"
            ? { name: "asc" }
            : [{ createdAt: "desc" }, { name: "asc" }],
      include: {
        images: {
          orderBy: { position: "asc" },
          take: 1,
          select: { id: true, embedding: true },
        },
      },
    }),
    getStockBreakdownByProduct(organizationId, {}, db),
  ]);

  const allCount = allMeta.length;
  const activeMeta = allMeta.filter((p) => p.active);
  const activeCount = activeMeta.length;
  const inactiveCount = allCount - activeCount;
  const lowStockCount = activeMeta.filter(
    (p) => (stockMap.get(p.id)?.available ?? 0) <= LOW_STOCK_THRESHOLD,
  ).length;
  const totalUnits = activeMeta.reduce(
    (sum, p) => sum + Math.max(0, stockMap.get(p.id)?.available ?? 0),
    0,
  );

  let filtered = matchingProducts;
  if (statusFilter === "low") {
    filtered = filtered.filter((p) => (stockMap.get(p.id)?.available ?? 0) <= LOW_STOCK_THRESHOLD);
  }
  if (sort === "Lowest stock") {
    filtered = [...filtered].sort(
      (a, b) => (stockMap.get(a.id)?.available ?? 0) - (stockMap.get(b.id)?.available ?? 0),
    );
  }

  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const products = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const link = (overrides: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    const merged = {
      q: query || undefined,
      status: statusFilter,
      view: isList ? "list" : undefined,
      sort: sort !== "Featured" ? sort : undefined,
      page: undefined,
      ...overrides,
    };
    for (const [key, value] of Object.entries(merged)) if (value) next.set(key, value);
    const qs = next.toString();
    return qs ? `/catalogue?${qs}` : "/catalogue";
  };
  const pageLink = (p: number) => link({ page: String(p) });

  const tabs = [
    { label: "All products", value: undefined, count: allCount },
    { label: "Low stock", value: "low", count: lowStockCount },
    { label: "Inactive", value: "inactive", count: inactiveCount },
  ];

  const stockBadge = (active: boolean, stock: number) => {
    if (!active) {
      return (
        <span className="stockLabel off">
          Inactive
        </span>
      );
    }
    if (stock <= 0) {
      return (
        <span className="stockLabel zero">
          Sold out
        </span>
      );
    }
    if (stock <= LOW_STOCK_THRESHOLD) {
      return (
        <span className="stockLabel few">
          Only {stock} left
        </span>
      );
    }
    return (
      <span className="stockLabel">
        {stock} in stock
      </span>
    );
  };

  return (
    <div className="catalogue3">
      <div className="between heading">
        <div>
          <h1>Catalogue</h1>
          <p>
            {activeCount} active, {totalUnits} in stock
          </p>
        </div>
        <div className="tools">
          {org?.slug && (
            <Link href={`/chat/${org.slug}`} className="btn catToolBtn" aria-label="View store" title="View store">
              <Store size={16} />
              <span>View store</span>
            </Link>
          )}
          <Link href="/catalogue/import" className="btn catToolBtn" aria-label="Import or export CSV" title="Import or export CSV">
            <ArrowUpDown size={16} />
            <span>CSV</span>
          </Link>
          <Link href="/catalogue/new" className="btn primary">
            <Plus size={16} />
            New product
          </Link>
        </div>
      </div>

      <CatalogueMediaAgent />

      <div className="catToolbar">
        <div className="segments" role="navigation" aria-label="Filter by status">
          {tabs.filter((f) => f.value === undefined || f.count > 0).map((f) => {
            const active = statusFilter === f.value;
            return (
              <Link
                key={f.label}
                href={link({ status: f.value, page: undefined })}
                aria-pressed={active}
              >
                {f.label}
                <span>{f.count}</span>
              </Link>
            );
          })}
        </div>

        <form action="/catalogue" className="find">
          {statusFilter && <input type="hidden" name="status" value={statusFilter} />}
          {isList && <input type="hidden" name="view" value="list" />}
          {sort !== "Featured" && <input type="hidden" name="sort" value={sort} />}
          <Search size={16} />
          <input
            type="search"
            name="q"
            defaultValue={query}
            aria-label="Search catalogue"
            placeholder="Search products"
          />
        </form>

        <CatalogueSortSelect
          sort={sort}
          baseParams={{
            q: query || undefined,
            status: statusFilter,
            view: isList ? "list" : undefined,
          }}
        />

        <div className="switchView" role="group" aria-label="View mode">
          <Link
            href={link({ view: undefined })}
            aria-label="Grid view"
            aria-pressed={!isList}
          >
            <LayoutGrid size={16} />
          </Link>
          <Link
            href={link({ view: "list" })}
            aria-label="List view"
            aria-pressed={isList}
          >
            <List size={16} />
          </Link>
        </div>
      </div>

      {products.length > 0 && (
        <div className={isList ? "catList card" : "catGrid"}>
          {products.map((p) => {
            const stock = stockMap.get(p.id)?.available ?? 0;
            const variant = p.variantAttributes as Record<string, string> | null;
            const thumbnail = p.images[0];
            const isIndexed = Boolean(thumbnail && thumbnail.embedding.length > 0);
            const variantLine = variant
              ? [...new Set(Object.values(variant).filter(Boolean))].join(", ") || "Standard"
              : "Standard";

            return (
              <Link
                key={p.id}
                href={`/catalogue/${p.id}`}
                className={isList ? "catEntry" : "catTile card"}
              >
                <span className="catPhoto">
                  {thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element -- tenant-private, authenticated route
                    <img className="goods" src={`/api/product-images/${thumbnail.id}`} alt={p.name} />
                  ) : (
                    <Avatar name={p.name} size={isList ? "thumb" : "lg"} shape="tile" />
                  )}
                  {!isList && thumbnail && !isIndexed && (
                    <span className="photoFlag" title="Customers can't find this product by sending a photo yet">
                      Photo search off
                    </span>
                  )}
                  {!isList && <span className="photoStock">{stockBadge(p.active, stock)}</span>}
                </span>

                <span className="catName min-w-0 flex-1">
                  <strong>{p.name}</strong>
                  {isList && (
                    <small>
                      {p.sku}, {variantLine}
                    </small>
                  )}
                </span>

                <span className="catBottom">
                  <b>{formatMoney(p.priceCents, p.currency)}</b>
                  {stockBadge(p.active, stock)}
                </span>

                {isList && <ChevronRight size={18} />}
              </Link>
            );
          })}
        </div>
      )}

      {products.length === 0 && (
        <p className="empty">
          {query ? (
            `No products match "${query}".`
          ) : (
            <>
              No products match this view.{" "}
              <Link href="/catalogue/new" className="link">
                Add the first one
              </Link>
              .
            </>
          )}
        </p>
      )}

      {totalPages > 1 && (
        <div className="between pt-2 text-sm text-text-muted">
          <span className="font-tabular">
            Page {page} of {totalPages}
          </span>
          <div className="tools">
            {page > 1 && (
              <Link href={pageLink(page - 1)} className="btn btn-sm">
                Previous
              </Link>
            )}
            {page < totalPages && (
              <Link href={pageLink(page + 1)} className="btn btn-sm">
                Next
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
