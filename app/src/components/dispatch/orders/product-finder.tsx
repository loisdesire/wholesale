"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Package, Plus, Search, X } from "lucide-react";
import { formatMoney } from "@/lib/format";
import { nameKey, sortOptionValues } from "@/lib/product-options";

export type FinderProduct = {
  id: string;
  name: string;
  sku?: string;
  /** "M, Black" when the item comes in more than one size or colour; null otherwise. */
  variantLabel: string | null;
  imageId?: string | null;
  priceCents: number;
  moq: number;
  stock: number;
};

type Group = { key: string; name: string; imageId: string | null; options: FinderProduct[] };

const FIRST_SHOWN = 3;

/** A form field: search and pick one product, submitted as a hidden input named `name`. */
export function ProductPickField({
  name,
  products,
  optional,
}: {
  name: string;
  products: FinderProduct[];
  optional?: boolean;
}) {
  const [picked, setPicked] = useState<FinderProduct | null>(null);
  const [open, setOpen] = useState(!optional);
  const input = useRef<HTMLInputElement>(null);
  // The form clears itself after a successful submit; clear the pick with it.
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const clear = () => {
      setPicked(null);
      setOpen(!optional);
    };
    form.addEventListener("reset", clear);
    return () => form.removeEventListener("reset", clear);
  }, [optional]);
  return (
    <>
      <input ref={input} type="hidden" name={name} value={picked?.id ?? ""} />
      {picked ? (
        <div className="finderPicked">
          <span className="finderPhoto">
            {picked.imageId ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/product-images/${picked.imageId}`} alt="" />
            ) : (
              <Package aria-hidden size={20} />
            )}
          </span>
          <span className="finderInfo">
            <b>{picked.name}</b>
            <small>
              {picked.variantLabel ? `${picked.variantLabel}, ` : ""}
              {formatMoney(picked.priceCents)}, {picked.stock} in stock
              {picked.moq > 1 ? `, min ${picked.moq}` : ""}
            </small>
          </span>
          <button type="button" className="link" onClick={() => { setPicked(null); setOpen(true); }}>
            Change
          </button>
        </div>
      ) : open ? (
        <ProductFinder
          products={products}
          autoFocus={!!optional}
          onPick={(p) => setPicked(p)}
          onClose={optional ? () => setOpen(false) : undefined}
        />
      ) : (
        <button type="button" className="link" onClick={() => setOpen(true)}>
          <Plus size={16} />
          Add a product
        </button>
      )}
    </>
  );
}

/**
 * Find a product by typing instead of scrolling a long list: name, SKU, size or colour, any
 * order ("gold L lace"). Sizes and colours of one item are one row with a button each.
 */
export function ProductFinder({
  products,
  onPick,
  pickedIds,
  onClose,
  autoFocus = true,
}: {
  products: FinderProduct[];
  onPick: (p: FinderProduct) => void;
  /** Already on the order: shown with a tick. */
  pickedIds?: Set<string>;
  onClose?: () => void;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState("");

  const groups = useMemo(() => {
    const byName = new Map<string, Group>();
    for (const p of products) {
      const k = nameKey(p.name);
      const g = byName.get(k) ?? { key: k, name: p.name, imageId: null, options: [] };
      g.options.push(p);
      g.imageId ??= p.imageId ?? null;
      byName.set(k, g);
    }
    for (const g of byName.values()) {
      const order = sortOptionValues(g.options.map((o) => o.variantLabel ?? ""));
      g.options.sort((a, b) => order.indexOf(a.variantLabel ?? "") - order.indexOf(b.variantLabel ?? ""));
    }
    return [...byName.values()];
  }, [products]);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = words.length
    ? groups
        .map((g) => {
          // Every word must appear in the name, a SKU, or an option of this item.
          const hay = (o: FinderProduct) => `${g.name} ${o.sku ?? ""} ${o.variantLabel ?? ""}`.toLowerCase();
          const options = g.options.filter((o) => words.every((w) => hay(o).includes(w)));
          return options.length ? { ...g, options } : null;
        })
        .filter((g): g is Group => g !== null)
    : groups;
  const shown = words.length ? matches : matches.slice(0, FIRST_SHOWN);

  return (
    <div className="finder">
      <div className="finderSearch">
        <Search aria-hidden size={18} />
        <input
          autoFocus={autoFocus}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, SKU, size or colour"
          aria-label="Search products"
        />
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close search">
            <X size={18} />
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <p className="finderEmpty">Nothing matches “{query.trim()}”.</p>
      ) : (
        <ul className="finderList">
          {shown.map((g) => {
            const single = g.options.length === 1 && !g.options[0].variantLabel;
            const stock = g.options.reduce((n, o) => n + Math.max(0, o.stock), 0);
            const prices = [...new Set(g.options.map((o) => o.priceCents))].sort((a, b) => a - b);
            const only = g.options[0];
            const picked = single && pickedIds?.has(only.id);
            return (
              <li key={g.key} className="finderItem">
                <span className="finderPhoto">
                  {g.imageId ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/product-images/${g.imageId}`} alt="" loading="lazy" />
                  ) : (
                    <Package aria-hidden size={20} />
                  )}
                </span>
                <span className="finderInfo">
                  <b>{g.name}</b>
                  <small>
                    {prices.length > 1 ? `From ${formatMoney(prices[0])}` : formatMoney(prices[0])}
                    {", "}
                    <span className={stock > 0 ? undefined : "out"}>{stock > 0 ? `${stock} in stock` : "Sold out"}</span>
                    {single && only.moq > 1 ? `, min ${only.moq}` : ""}
                  </small>
                  {!single && (
                    <span className="finderOptions" role="group" aria-label={`${g.name} options`}>
                      {g.options.map((o) => (
                        <button
                          type="button"
                          key={o.id}
                          disabled={o.stock <= 0}
                          aria-pressed={pickedIds?.has(o.id) ?? false}
                          onClick={() => onPick(o)}
                          title={`${o.stock} in stock`}
                        >
                          {pickedIds?.has(o.id) && <Check aria-hidden size={14} />}
                          {o.variantLabel ?? "Plain"}
                          <em>{o.stock}</em>
                        </button>
                      ))}
                    </span>
                  )}
                </span>
                {single && (
                  <button
                    type="button"
                    className="finderAdd"
                    disabled={only.stock <= 0}
                    aria-pressed={picked}
                    onClick={() => onPick(only)}
                  >
                    {picked ? <Check aria-hidden size={16} /> : null}
                    {picked ? "Added" : "Add"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!words.length && matches.length > FIRST_SHOWN && (
        <p className="finderMore">Showing {FIRST_SHOWN} of {matches.length}. Type to find the rest.</p>
      )}
    </div>
  );
}
