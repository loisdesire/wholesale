import { ArrowLeft } from "lucide-react";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { createProductAction } from "../actions";
import { ProductForm } from "../product-form";
import "../catalogue.css";
import { BackLink } from "@/components/back-link";

export const metadata = { title: "New product" };

export default async function NewProductPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const { from } = await searchParams;
  let defaultValues:
    | {
        name?: string;
        attributes?: Record<string, string>;
        priceNaira?: number;
        costNaira?: number;
        moq?: number;
        unit?: string;
        active?: boolean;
        priceTiers?: { minQuantity: number; priceNaira: number }[];
      }
    | undefined;

  if (from) {
    const session = await auth();
    const organizationId = session!.user.organizationId;
    const db = tenantDb(organizationId);
    const source = await db.product.findFirst({
      where: { id: from, organizationId },
      include: { priceTiers: { orderBy: { minQuantity: "asc" } } },
    });
    if (source) {
      defaultValues = {
        name: source.name,
        // Same option names, blank values: the new one is a different size or colour.
        attributes: Object.fromEntries(
          Object.keys((source.variantAttributes as Record<string, string> | null) ?? { size: "" }).map((k) => [k, ""])
        ),
        priceNaira: source.priceCents / 100,
        costNaira: source.costCents ? source.costCents / 100 : undefined,
        moq: source.moq,
        unit: source.unit,
        active: source.active,
        priceTiers: source.priceTiers.map((t) => ({
          minQuantity: t.minQuantity,
          priceNaira: t.priceCents / 100,
        })),
      };
    }
  }

  return (
    <div className="catalogue3">
      <BackLink href="/catalogue" className="orderBack">
        <ArrowLeft size={16} />
        Catalogue
      </BackLink>
      <div className="between heading">
        <div>
          <h1>{from ? "New size or colour" : "New product"}</h1>
          {from && <p>Same item, its own stock. Keep the name the same.</p>}
        </div>
      </div>

      <div className="card padded max-w-3xl">
        <ProductForm
          action={createProductAction}
          submitLabel="Save product"
          defaultValues={defaultValues}
          showOpeningStock
          showImageUpload
          copyPhotosFrom={from && defaultValues ? from : undefined}
        />
      </div>
    </div>
  );
}
