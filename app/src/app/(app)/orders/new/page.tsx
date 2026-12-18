import { auth } from "@/lib/auth";
import { groupedNames, nameKey, optionText } from "@/lib/product-options";
import { tenantDb } from "@/lib/db";
import { getStockByProduct } from "@/lib/stock";
import { recentCustomersForPicker } from "@/lib/customer-picker";
import { NewOrderForm } from "./new-order-form";
import "@/components/dispatch/orders/orders.css";

export const metadata = { title: "New order" };

export default async function NewOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string; conversationId?: string }>;
}) {
  const { customerId, conversationId } = await searchParams;
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const db = tenantDb(organizationId);

  const [customers, products, stockMap] = await Promise.all([
    recentCustomersForPicker(organizationId, customerId),
    db.product.findMany({
      where: { organizationId, active: true },
      include: {
        priceTiers: { orderBy: { minQuantity: "asc" } },
        images: { select: { id: true }, orderBy: { position: "asc" }, take: 1 },
      },
      orderBy: { name: "asc" },
    }),
    getStockByProduct(organizationId, db),
  ]);

  const grouped = groupedNames(products);
  const productOptions = products.map((p) => {
    return {
      id: p.id,
      sku: p.sku,
      name: p.name,
      variantLabel: grouped.has(nameKey(p.name)) ? optionText(p.variantAttributes) : null,
      imageId: p.images[0]?.id ?? null,
      priceCents: p.priceCents,
      priceTiers: p.priceTiers.map((t) => ({
        minQuantity: t.minQuantity,
        priceCents: t.priceCents,
      })),
      moq: p.moq,
      unit: p.unit,
      stock: stockMap.get(p.id) ?? 0,
    };
  });

  return (
    <NewOrderForm
      customers={customers}
      products={productOptions}
      defaultCustomerId={customerId}
      conversationId={conversationId}
    />
  );
}
