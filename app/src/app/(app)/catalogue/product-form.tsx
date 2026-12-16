"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { Copy, ImagePlus, Plus, Trash2 } from "lucide-react";
import { currencySymbol } from "@/lib/locale";
import type { FormState } from "./actions";

type AttributeRow = { key: string; value: string };
type PriceTierRow = { minQuantity: string; priceNaira: string };

type Props = {
  action: (prevState: FormState, formData: FormData) => Promise<FormState>;
  submitLabel: string;
  defaultValues?: {
    sku?: string;
    name?: string;
    attributes?: Record<string, string>;
    priceNaira?: number;
    costNaira?: number;
    moq?: number;
    unit?: string;
    active?: boolean;
    priceTiers?: { minQuantity: number; priceNaira: number }[];
  };
  showOpeningStock?: boolean;
  showImageUpload?: boolean;
  duplicateHref?: string;
};

export function ProductForm({
  action,
  submitLabel,
  defaultValues,
  showOpeningStock,
  showImageUpload,
  duplicateHref,
}: Props) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {
    error: null,
  });

  const initialAttributes: AttributeRow[] = defaultValues?.attributes
    ? Object.entries(defaultValues.attributes).map(([key, value]) => ({ key, value }))
    : [
        { key: "colour", value: "" },
        { key: "size", value: "" },
      ];
  const [attributes, setAttributes] = useState<AttributeRow[]>(initialAttributes);
  const [tiers, setTiers] = useState<PriceTierRow[]>(
    (defaultValues?.priceTiers ?? []).map((t) => ({
      minQuantity: String(t.minQuantity),
      priceNaira: String(t.priceNaira),
    })),
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const attributesJson = JSON.stringify(
    Object.fromEntries(
      attributes.filter((a) => a.key.trim() && a.value.trim()).map((a) => [a.key.trim(), a.value.trim()]),
    ),
  );
  const priceTiersJson = JSON.stringify(
    tiers
      .filter((t) => t.minQuantity && t.priceNaira)
      .map((t) => ({ minQuantity: Number(t.minQuantity), priceNaira: Number(t.priceNaira) })),
  );

  return (
    <form action={formAction} className="productEditor">
      <input type="hidden" name="attributesJson" value={attributesJson} />
      <input type="hidden" name="priceTiersJson" value={priceTiersJson} />

      {showImageUpload && (
        <label className="photoDrop">
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- local object URL preview before submit
            <img src={previewUrl} alt="Selected product" className="goods" />
          ) : null}
          <span>
            <ImagePlus size={17} />
            {previewUrl ? "Change photo" : "Choose photo"}
          </span>
          <small>JPG, PNG or WebP up to 5 MB (optional)</small>
          <input
            id="image"
            name="image"
            type="file"
            aria-label="Choose photos"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (!["image/jpeg", "image/png", "image/webp"].includes(f.type) || f.size > 5 * 1024 * 1024) {
                setPhotoError("Choose a JPG, PNG or WebP up to 5 MB.");
                e.target.value = "";
                return;
              }
              setPhotoError(null);
              if (previewUrl) URL.revokeObjectURL(previewUrl);
              setPreviewUrl(URL.createObjectURL(f));
            }}
          />
        </label>
      )}
      {photoError && <p role="alert">{photoError}</p>}

      <div className="skuFields">
        <label>
          Product name
          <input name="name" type="text" defaultValue={defaultValues?.name} required />
        </label>
        <label>
          SKU
          <input name="sku" type="text" defaultValue={defaultValues?.sku} required />
        </label>
        <label>
          Unit
          <input name="unit" type="text" defaultValue={defaultValues?.unit ?? "piece"} />
        </label>
        <label>
          Minimum order
          <input
            name="moq"
            type="number"
            inputMode="numeric"
            step="1"
            min="1"
            defaultValue={defaultValues?.moq ?? 1}
          />
        </label>
        <label>
          Wholesale price ({currencySymbol()})
          <input
            name="priceNaira"
            type="number"
            inputMode="numeric"
            step="0.01"
            min="0.01"
            defaultValue={defaultValues?.priceNaira}
            required
          />
        </label>
        <label>
          Unit cost ({currencySymbol()}, optional)
          <input
            name="costNaira"
            type="number"
            inputMode="numeric"
            step="0.01"
            min="0.01"
            defaultValue={defaultValues?.costNaira}
          />
        </label>
        {showOpeningStock && (
          <label>
            Opening stock
            <input
              name="openingStock"
              type="number"
              inputMode="numeric"
              step="1"
              min="0"
              defaultValue={0}
            />
          </label>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="between">
          <span className="text-[13px] font-medium text-ink">Variant attributes</span>
          <button
            type="button"
            onClick={() => setAttributes((prev) => [...prev, { key: "", value: "" }])}
            className="btn btn-sm"
          >
            <Plus size={14} />
            Add attribute
          </button>
        </div>
        <p className="text-xs text-text-muted">
          Colour, size, or anything else specific to this business (material, model, packaging).
        </p>
        {attributes.map((attr, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Attribute (e.g. colour)"
              value={attr.key}
              onChange={(e) =>
                setAttributes((prev) => prev.map((a, j) => (j === i ? { ...a, key: e.target.value } : a)))
              }
              onFocus={(e) => e.target.select()}
              className="input w-1/3 min-w-[5.5rem]"
            />
            <input
              type="text"
              placeholder="Value (e.g. Black)"
              value={attr.value}
              onChange={(e) =>
                setAttributes((prev) => prev.map((a, j) => (j === i ? { ...a, value: e.target.value } : a)))
              }
              onFocus={(e) => e.target.select()}
              className="input flex-1"
            />
            <button
              type="button"
              aria-label="Remove attribute"
              onClick={() => setAttributes((prev) => prev.filter((_, j) => j !== i))}
              className="btn btn-sm"
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <div className="between">
          <span className="text-[13px] font-medium text-ink">Wholesale price tiers (optional)</span>
          <button
            type="button"
            onClick={() => setTiers((prev) => [...prev, { minQuantity: "", priceNaira: "" }])}
            className="btn btn-sm"
          >
            <Plus size={14} />
            Add price tier
          </button>
        </div>
        <p className="text-xs text-text-muted">
          Quantity breaks (e.g. 10+ units at a lower price). The base price above applies below the lowest tier.
        </p>
        {tiers.map((tier, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              type="number"
              min="1"
              step="1"
              placeholder="Min qty"
              value={tier.minQuantity}
              onChange={(e) =>
                setTiers((prev) => prev.map((t, j) => (j === i ? { ...t, minQuantity: e.target.value } : t)))
              }
              className="input w-24"
            />
            <input
              type="number"
              min="0.01"
              step="0.01"
              placeholder={`Price (${currencySymbol()}) at that qty`}
              value={tier.priceNaira}
              onChange={(e) =>
                setTiers((prev) => prev.map((t, j) => (j === i ? { ...t, priceNaira: e.target.value } : t)))
              }
              className="input flex-1"
            />
            <button
              type="button"
              aria-label="Remove price tier"
              onClick={() => setTiers((prev) => prev.filter((_, j) => j !== i))}
              className="btn btn-sm"
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      <label className="liveProduct">
        <input type="checkbox" name="active" defaultChecked={defaultValues?.active ?? true} />
        Show in storefront
      </label>

      {state.error && <p role="alert">{state.error}</p>}

      <button type="submit" disabled={pending} className="btn primary">
        {pending ? "Saving..." : submitLabel}
      </button>

      {duplicateHref && (
        <Link href={duplicateHref} className="btn">
          <Copy size={16} />
          Create variant with new SKU
        </Link>
      )}
    </form>
  );
}
