"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { withOption } from "@/lib/product-options";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  ShoppingBag,
  Trash2,
  UserRound,
} from "lucide-react";
import { useSubmitAction } from "@/lib/use-submit-action";
import { createOrderAction } from "../actions";
import { formatMoney } from "@/lib/format";
import { resolveUnitPriceCents } from "@/lib/pricing";
import type { PickerCustomer } from "@/lib/customer-picker";
import { ProductPhoto } from "@/components/dispatch/orders/product-photo";

/** Web and Telegram customers have an internal key, not a phone number. */
function contactOf(phone: string) {
  if (phone.startsWith("web_")) return "Web chat visitor";
  if (phone.startsWith("tg_")) return "Telegram user";
  return phone;
}

type ProductOption = {
  id: string;
  sku: string;
  name: string;
  variantLabel: string | null;
  imageId: string | null;
  priceCents: number;
  priceTiers: { minQuantity: number; priceCents: number }[];
  moq: number;
  unit: string;
  stock: number;
};
type CartLine = { productId: string; quantity: number };

export function NewOrderForm({
  customers,
  products,
  defaultCustomerId,
  conversationId,
}: {
  customers: PickerCustomer[];
  products: ProductOption[];
  defaultCustomerId?: string;
  conversationId?: string;
}) {
  const { state, pending, formProps } = useSubmitAction(createOrderAction, {
    error: null,
  });
  const [customerMode, setCustomerMode] = useState<"existing" | "new">(
    defaultCustomerId
      ? "existing"
      : customers.length > 0
        ? "existing"
        : "new",
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState(
    defaultCustomerId ?? "",
  );
  const [options, setOptions] = useState<PickerCustomer[]>(customers);
  const [known, setKnown] = useState<Map<string, PickerCustomer>>(
    () => new Map(customers.map((c) => [c.id, c])),
  );
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    const text = search.trim();
    const mine = ++requestId.current;
    const timer = setTimeout(
      async () => {
        setSearching(true);
        try {
          const res = await fetch(
            `/api/customers/search?q=${encodeURIComponent(text)}`,
          );
          if (!res.ok) return;
          const data = (await res.json()) as { customers: PickerCustomer[] };
          if (mine !== requestId.current) return;
          setKnown((prev) => {
            const next = new Map(prev);
            for (const c of data.customers) next.set(c.id, c);
            return next;
          });
          setOptions(data.customers);
        } catch {
          // Offline or hiccup: keep showing what we have.
        } finally {
          if (mine === requestId.current) setSearching(false);
        }
      },
      text ? 250 : 0,
    );
    return () => clearTimeout(timer);
  }, [search]);

  const selectedKnown = selectedCustomerId
    ? known.get(selectedCustomerId)
    : undefined;
  const shownOptions =
    selectedKnown && !options.some((c) => c.id === selectedKnown.id)
      ? [selectedKnown, ...options]
      : options;

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );
  const [cart, setCart] = useState<CartLine[]>(() =>
    products[0]
      ? [{ productId: products[0].id, quantity: Math.max(1, products[0].moq) }]
      : [],
  );

  const agreedFor = (productId: string) =>
    customerMode === "existing"
      ? known.get(selectedCustomerId)?.agreed[productId]
      : undefined;
  const unitPriceFor = (product: ProductOption, qty: number) =>
    resolveUnitPriceCents(
      product.priceCents,
      product.priceTiers,
      qty,
      agreedFor(product.id),
    );

  const total = cart.reduce((sum, line) => {
    const product = productMap.get(line.productId);
    return sum + (product ? unitPriceFor(product, line.quantity) * line.quantity : 0);
  }, 0);

  function updateLine(index: number, patch: Partial<CartLine>) {
    setCart((prev) =>
      prev.map((l, i) => (i === index ? { ...l, ...patch } : l)),
    );
  }

  function addProductLine() {
    if (products.length === 0) return;
    const next =
      products.find(
        (p) => p.stock > 0 && !cart.some((l) => l.productId === p.id),
      ) ??
      products.find((p) => !cart.some((l) => l.productId === p.id)) ??
      products[0];
    setCart((prev) => [
      ...prev,
      { productId: next.id, quantity: Math.max(1, next.moq) },
    ]);
  }

  function removeLine(index: number) {
    setCart((prev) => prev.filter((_, i) => i !== index));
  }

  const moqInvalid = cart.some((line) => {
    const p = productMap.get(line.productId);
    return !p || line.quantity < p.moq;
  });

  return (
    <form {...formProps} className="orderUI">
      <input type="hidden" name="itemsJson" value={JSON.stringify(cart)} />
      {conversationId && (
        <input type="hidden" name="conversationId" value={conversationId} />
      )}

      <Link href="/orders" className="orderBack">
        <ArrowLeft size={16} />
        Orders
      </Link>
      <h1>New order</h1>

      <div className="orderGrid">
        <div className="orderStack">
          <section className="card">
            <h2>
              <UserRound />
              Customer
            </h2>

            <div className="segments">
              <button
                type="button"
                aria-pressed={customerMode === "existing"}
                onClick={() => setCustomerMode("existing")}
              >
                Existing customer
              </button>
              <button
                type="button"
                aria-pressed={customerMode === "new"}
                onClick={() => setCustomerMode("new")}
              >
                New customer
              </button>
              <input
                type="hidden"
                name="customerMode"
                value={customerMode}
              />
            </div>

            {customerMode === "existing" ? (
              <>
                <input type="hidden" name="customerId" value={selectedCustomerId} />
                {selectedKnown ? (
                  <div className="buyerPicked">
                    <span>
                      <strong>{selectedKnown.name ?? "Unnamed"}</strong>
                      <small>{contactOf(selectedKnown.phone)}</small>
                    </span>
                    <button type="button" onClick={() => setSelectedCustomerId("")}>
                      Change
                    </button>
                  </div>
                ) : (
                  <div className="buyerSearch">
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search by name or phone"
                      aria-label="Search customers by name or phone"
                    />
                    <ul role="listbox" aria-label="Customers">
                      {shownOptions.slice(0, 6).map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={false}
                            onClick={() => setSelectedCustomerId(c.id)}
                          >
                            <strong>{c.name ?? "Unnamed"}</strong>
                            <small>{contactOf(c.phone)}</small>
                          </button>
                        </li>
                      ))}
                      {shownOptions.length === 0 && (
                        <li className="buyerEmpty">{searching ? "Searching..." : "No customers match"}</li>
                      )}
                    </ul>
                  </div>
                )}
              </>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <label>
                  Name
                  <input name="customerName" type="text" />
                </label>
                <label>
                  Phone
                  <input name="customerPhone" type="text" required />
                </label>
              </div>
            )}

            <label>
              Delivery address
              <input
                name="deliveryAddress"
                type="text"
                placeholder="Street, city and state"
              />
            </label>
          </section>

          <section className="card">
            <h2>
              <ShoppingBag />
              Order items <em>{cart.length}</em>
            </h2>

            {products.length === 0 ? (
              <p className="empty">No active products in your catalogue yet.</p>
            ) : (
              <>
                {cart.map((line, i) => {
                  const product = productMap.get(line.productId) ?? products[0];
                  const unitPrice = unitPriceFor(product, line.quantity);
                  const isAgreed = agreedFor(product.id) != null;
                  return (
                    <div key={`${line.productId}-${i}`} className="buildLine">
                      <div className="between gap-3">
                        <ProductPhoto
                          imageId={product.imageId}
                          name={product.name}
                        />
                        <select
                          aria-label="Product"
                          value={line.productId}
                          onChange={(e) => {
                            const nextProd = productMap.get(e.target.value);
                            updateLine(i, {
                              productId: e.target.value,
                              quantity: Math.max(1, nextProd?.moq ?? 1),
                            });
                          }}
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {withOption(p.name, p.variantLabel)}, {p.stock} left
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          aria-label="Remove product"
                          disabled={cart.length === 1}
                          onClick={() => removeLine(i)}
                          className="h-11 w-10 shrink-0 justify-center rounded-lg text-[#697184] hover:text-[#b43442] disabled:opacity-35"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                      <div className="lineFields">
                        <label>
                          Qty (min {product.moq})
                          <input
                            type="number"
                            min={product.moq}
                            step={1}
                            required
                            value={line.quantity || ""}
                            onChange={(e) =>
                              updateLine(i, {
                                quantity: Math.max(1, Number(e.target.value)),
                              })
                            }
                          />
                        </label>
                        <label>
                          Unit price{isAgreed ? " (agreed)" : ""}
                          <input
                            readOnly
                            value={formatMoney(unitPrice)}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
                <button
                  type="button"
                  className="link"
                  onClick={addProductLine}
                >
                  <Plus size={16} />
                  Add product
                </button>
              </>
            )}
          </section>
        </div>

        <section className="card overviewOrder">
          <h2>Summary</h2>
          {cart.map((line, i) => {
            const product = productMap.get(line.productId);
            if (!product) return null;
            const unitPrice = unitPriceFor(product, line.quantity);
            return (
              <div key={`${line.productId}-${i}`} className="between">
                <span>
                  {line.quantity} × {withOption(product.name, product.variantLabel)}
                </span>
                <b className="shrink-0 whitespace-nowrap">{formatMoney(unitPrice * line.quantity)}</b>
              </div>
            );
          })}
          <div className="between orderSum">
            Total <strong>{formatMoney(total)}</strong>
          </div>
          <label>
            Internal note
            <textarea
              name="notes"
              placeholder="Packing or delivery instructions"
            />
          </label>
          <small>
            Stock is reserved when you confirm the order.
          </small>
          {/* On phones this becomes the fixed bottom action bar and replaces the tab bar
              (MOBILE.md); on wider screens .confirmBar is display: contents. */}
          <div className="confirmBar">
            {state.error && <p role="alert">{state.error}</p>}
            <button
              type="submit"
              disabled={pending || cart.length === 0 || moqInvalid}
              className="btn primary"
            >
              {pending ? "Creating…" : "Create draft order"}
              <ArrowRight size={16} />
            </button>
          </div>
        </section>
      </div>
    </form>
  );
}
