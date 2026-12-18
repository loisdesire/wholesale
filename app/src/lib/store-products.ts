import { tenantDb } from "@/lib/db";
import { getStockByProduct } from "@/lib/stock";
import { groupedNames, nameKey, optionText } from "@/lib/product-options";
import type { FinderProduct } from "@/components/dispatch/orders/product-finder";

/** Active products that have a photo: the ones that can be featured at the top of the store. */
export async function storeProductOptions(organizationId: string): Promise<FinderProduct[]> {
  const db = tenantDb(organizationId);
  const [products, stock] = await Promise.all([
    db.product.findMany({
      where: { organizationId, active: true, images: { some: {} } },
      include: { images: { select: { id: true }, orderBy: { position: "asc" }, take: 1 } },
      orderBy: { name: "asc" },
      take: 500,
    }),
    getStockByProduct(organizationId, db),
  ]);
  const grouped = groupedNames(products);
  return products.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    variantLabel: grouped.has(nameKey(p.name)) ? optionText(p.variantAttributes) : null,
    imageId: p.images[0]?.id ?? null,
    priceCents: p.priceCents,
    moq: p.moq,
    stock: stock.get(p.id) ?? 0,
  }));
}
