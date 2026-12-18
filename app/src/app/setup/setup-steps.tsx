"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Copy, ExternalLink, ImagePlus, Layers } from "lucide-react";
import { useSubmitAction } from "@/lib/use-submit-action";
import { formatMoney } from "@/lib/format";
import { createProductAction } from "@/app/(app)/catalogue/actions";
import { savePaymentAction, saveShopAction } from "./actions";

/** Moves to the next step once a form saves. */
function useNextOnSave(saved: boolean | undefined, next: string) {
  const router = useRouter();
  useEffect(() => {
    if (saved) router.push(next);
  }, [saved, next, router]);
}

function Footer({ pending, skipHref, label = "Continue" }: { pending: boolean; skipHref: string; label?: string }) {
  return (
    <div className="setupActions">
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Saving..." : label}
        {!pending && <ArrowRight size={16} />}
      </button>
      <Link href={skipHref} className="setupSkip">
        Skip for now
      </Link>
    </div>
  );
}

function ErrorLine({ error }: { error: string | null }) {
  return error ? <p role="alert" className="setupError">{error}</p> : null;
}

export function ShopStep({ name, slug }: { name: string; slug: string }) {
  const { state, pending, formProps } = useSubmitAction(saveShopAction, { error: null });
  useNextOnSave(state.saved, "/setup?step=2");
  return (
    <form {...formProps} className="setupForm">
      <h1>Your shop</h1>
      <p>This is what customers see when they open your store.</p>
      <label>
        Shop name
        <input name="name" defaultValue={name} required maxLength={80} />
      </label>
      <label>
        Store link
        <span className="setupPrefix">
          <em>/chat/</em>
          <input name="slug" defaultValue={slug} required maxLength={48} autoCapitalize="none" spellCheck={false} />
        </span>
        <small>Lowercase letters, numbers and hyphens.</small>
      </label>
      <ErrorLine error={state.error} />
      <Footer pending={pending} skipHref="/setup?step=2" />
    </form>
  );
}

export function PaymentStep({ paymentInstructions }: { paymentInstructions: string }) {
  const { state, pending, formProps } = useSubmitAction(savePaymentAction, { error: null });
  useNextOnSave(state.saved, "/setup?step=3");
  return (
    <form {...formProps} className="setupForm">
      <h1>Get paid</h1>
      <p>When you confirm an order, the AI sends these details to the customer.</p>
      <label>
        Bank details
        <textarea
          name="paymentInstructions"
          defaultValue={paymentInstructions}
          rows={4}
          maxLength={500}
          placeholder={"Bank: GTBank\nAccount name: Amara Styles Ltd\nAccount number: 0123456789"}
        />
      </label>
      <ErrorLine error={state.error} />
      <Footer pending={pending} skipHref="/setup?step=3" />
    </form>
  );
}

type AddedProduct = { id: string; name: string; priceCents: number; imageId: string | null };

function skuFrom(name: string) {
  const base = name.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 10).replace(/-+$/g, "");
  return `${base || "ITEM"}-${Math.floor(100 + Math.random() * 900)}`;
}

export function ProductsStep({ products }: { products: AddedProduct[] }) {
  const router = useRouter();
  const [preview, setPreview] = useState<string | null>(null);
  const [sku, setSku] = useState("");
  const { state, pending, formProps } = useSubmitAction(createProductAction, { error: null }, { resetOnSuccess: true });

  // Clear the photo preview once a product saves (render-time, not in an effect).
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.saved) {
      setPreview(null);
      setSku("");
    }
  }
  useEffect(() => {
    if (state.saved) router.refresh();
  }, [state, router]);

  return (
    <div className="setupForm">
      <h1>Add products</h1>
      <p>Add a few now. The AI uses the photo to answer customers who send a picture.</p>

      {products.length > 0 && (
        <ul className="setupAdded">
          {products.map((p) => (
            <li key={p.id}>
              {p.imageId ? (
                // eslint-disable-next-line @next/next/no-img-element -- tenant-private, authenticated route
                <img src={`/api/product-images/${p.imageId}`} alt="" />
              ) : (
                <span className="setupNoPhoto" />
              )}
              <b>{p.name}</b>
              <small>{formatMoney(p.priceCents)}</small>
            </li>
          ))}
        </ul>
      )}

      <form {...formProps} className="setupProduct">
        <input type="hidden" name="stay" value="1" />
        <input type="hidden" name="active" value="on" />
        <input type="hidden" name="sku" value={sku} />
        <label className="setupPhoto">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- local preview before upload
            <img src={preview} alt="" />
          ) : (
            <span>
              <ImagePlus size={20} />
              Photo
            </span>
          )}
          <input
            name="image"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Product photo"
            onChange={(e) => {
              const f = e.target.files?.[0];
              setPreview(f ? URL.createObjectURL(f) : null);
            }}
          />
        </label>
        <div className="setupProductFields">
          <label>
            Product name
            <input name="name" required maxLength={120} onChange={(e) => setSku(skuFrom(e.target.value))} />
          </label>
          <div className="setupTwo">
            <label>
              Price (₦)
              <input name="priceNaira" type="number" inputMode="decimal" min="0" step="any" required />
            </label>
            <label>
              In stock
              <input name="openingStock" type="number" inputMode="numeric" min="0" step="1" defaultValue={0} />
            </label>
          </div>
          <ErrorLine error={state.error} />
          <button type="submit" className="btn btn-secondary" disabled={pending}>
            {pending ? "Adding..." : products.length > 0 ? "Add another" : "Add product"}
          </button>
        </div>
      </form>

      <Link href="/catalogue/batch" className="setupBatch">
        <Layers size={16} />
        Lots of photos? Use the photo batch instead
      </Link>

      <div className="setupActions">
        <Link href="/setup?step=4" className="btn btn-primary">
          Continue <ArrowRight size={16} />
        </Link>
        {products.length === 0 && (
          <Link href="/setup?step=4" className="setupSkip">
            Skip for now
          </Link>
        )}
      </div>
    </div>
  );
}

export function ShareStep({ chatPath, children }: { chatPath: string; children?: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  const full = /^https?:\/\//.test(chatPath) ? chatPath : `${origin}${chatPath}`;

  return (
    <div className="setupForm">
      <h1>Share your store</h1>
      <p>Put this link in your WhatsApp status, Instagram bio or anywhere buyers find you. They browse, chat with the AI and order.</p>
      <div className="setupLink">
        <code>{full}</code>
        <div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(full);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              } catch {
                // clipboard blocked; the link is still on screen to copy by hand
              }
            }}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? "Copied" : "Copy link"}
          </button>
          <a href={chatPath} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
            <ExternalLink size={16} />
            Open store
          </a>
        </div>
      </div>
      {children && (
        <details className="setupLook">
          <summary>Make the store yours: headline and colour</summary>
          {children}
        </details>
      )}
      <p className="setupNote">Want Telegram too? Connect your bot in Settings. WhatsApp is coming soon.</p>
      <div className="setupActions">
        <Link href="/dashboard" className="btn btn-primary">
          Go to dashboard <ArrowRight size={16} />
        </Link>
      </div>
    </div>
  );
}
