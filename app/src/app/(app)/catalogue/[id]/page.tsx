import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { getStockBreakdown } from "@/lib/stock";
import { formatDateTime, formatMoney } from "@/lib/format";
import { ProductDetailTabs, type MovementRow } from "@/components/dispatch/catalogue/product-detail-tabs";
import { EditProductForm } from "./edit-product-form";
import { StockMovementForm } from "./stock-movement-form";
import { ProductImages } from "./product-images";
import "../catalogue.css";

const LOW_STOCK_THRESHOLD = 8;

const REASON_LABEL: Record<string, string> = {
  INITIAL_STOCK: "Opening balance",
  PURCHASE_RECEIVED: "Purchase received",
  SALE_RESERVED: "Sale reserved",
  SALE_FULFILLED: "Sale fulfilled",
  RESERVATION_RELEASED: "Reservation released",
  RETURN: "Customer return",
  RETURN_DAMAGED: "Customer return (damaged)",
  DAMAGE: "Set aside as damaged",
  DAMAGE_WRITTEN_OFF: "Damaged stock written off",
  MANUAL_ADJUSTMENT: "Manual adjustment",
};

export const metadata = { title: "Product" };

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const db = tenantDb(organizationId);

  const product = await db.product.findFirst({
    where: { id, organizationId },
    include: {
      priceTiers: { orderBy: { minQuantity: "asc" } },
      images: { orderBy: { position: "asc" }, select: { id: true } },
    },
  });
  if (!product) notFound();

  const [figures, movements] = await Promise.all([
    getStockBreakdown(product.id, db),
    db.stockMovement.findMany({
      where: { productId: product.id },
      include: { createdBy: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  const variant = product.variantAttributes as Record<string, string> | null;
  const variantLine = variant
    ? Object.values(variant).filter(Boolean).join(" / ") || "Standard"
    : "Standard";
  const thumbnail = product.images[0];

  const stockBadge = !product.active ? (
    <span className="stockLabel off">
      <i />
      Inactive
    </span>
  ) : figures.available <= 0 ? (
    <span className="stockLabel zero">
      <i />
      Sold out
    </span>
  ) : figures.available <= LOW_STOCK_THRESHOLD ? (
    <span className="stockLabel few">
      <i />
      Low · {figures.available} left
    </span>
  ) : (
    <span className="stockLabel">
      <i />
      {figures.available} in stock
    </span>
  );

  const movementRows: MovementRow[] = movements.map((m) => ({
    id: m.id,
    reasonLabel: REASON_LABEL[m.reason] ?? m.reason,
    createdAtLabel: formatDateTime(m.createdAt),
    reference: m.reference,
    note: m.note,
    createdByName: m.createdBy?.name ?? null,
    physicalDelta: m.physicalDelta,
    reservedDelta: m.reservedDelta,
    damagedDelta: m.damagedDelta,
  }));

  return (
    <div className="catalogue3">
      <Link href="/catalogue" className="orderBack">
        <ArrowLeft size={16} />
        Catalogue
      </Link>

      <div className="between heading">
        <div className="buyer">
          {thumbnail ? (
            // eslint-disable-next-line @next/next/no-img-element -- tenant-private, authenticated route
            <img className="goods" src={`/api/product-images/${thumbnail.id}`} alt={product.name} />
          ) : (
            <Avatar name={product.name} size="md" shape="tile" />
          )}
          <div>
            <h1>{product.name}</h1>
            <p>
              {product.sku} · {variantLine} · {formatMoney(product.priceCents, product.currency)} per {product.unit}
            </p>
          </div>
        </div>
        {stockBadge}
      </div>

      {/* Stock at a glance: available, on hand, reserved, damaged */}
      <div className="card padded mb-5">
        <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-[#eef0f6]" aria-hidden="true">
          {figures.available > 0 && (
            <span className="bg-[#087153]" style={{ flexGrow: figures.available, flexBasis: 0 }} />
          )}
          {figures.reserved > 0 && (
            <span className="bg-[#304fff]" style={{ flexGrow: figures.reserved, flexBasis: 0 }} />
          )}
          {figures.damaged > 0 && (
            <span className="bg-[#b1363c]" style={{ flexGrow: figures.damaged, flexBasis: 0 }} />
          )}
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            { label: "Available", value: figures.available, dot: "bg-[#087153]" },
            { label: "On hand", value: figures.physical, dot: "bg-[#697184]" },
            { label: "Reserved", value: figures.reserved, dot: "bg-[#304fff]" },
            { label: "Damaged", value: figures.damaged, dot: "bg-[#b1363c]" },
          ].map((f) => (
            <div key={f.label}>
              <dt className="flex items-center gap-1.5 text-xs text-text-muted">
                <span className={`h-2 w-2 rounded-full ${f.dot}`} />
                {f.label}
              </dt>
              <dd className="mt-0.5 font-tabular text-xl font-semibold text-ink">{f.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <ProductDetailTabs
        detailsSlot={
          <div className="productEditor">
            <ProductImages productId={product.id} images={product.images} />
            <EditProductForm
              productId={product.id}
              defaultValues={{
                sku: product.sku,
                name: product.name,
                attributes: variant ?? undefined,
                priceNaira: product.priceCents / 100,
                costNaira: product.costCents ? product.costCents / 100 : undefined,
                moq: product.moq,
                unit: product.unit,
                active: product.active,
                priceTiers: product.priceTiers.map((t) => ({
                  minQuantity: t.minQuantity,
                  priceNaira: t.priceCents / 100,
                })),
              }}
            />
          </div>
        }
        adjustSlot={<StockMovementForm productId={product.id} available={figures.available} />}
        movements={movementRows}
      />
    </div>
  );
}
