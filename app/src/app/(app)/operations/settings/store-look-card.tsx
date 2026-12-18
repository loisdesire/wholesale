"use client";

import type React from "react";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { ImagePlus, Package, PenLine, Trash2, X } from "lucide-react";
import { ProductFinder, type FinderProduct } from "@/components/dispatch/orders/product-finder";
import {
  removeStoreBannerAction,
  suggestStoreCopyAction,
  updateStoreLookAction,
  uploadStoreBannerAction,
  type FormState,
} from "./actions";

// Same values as src/lib/store-look.ts (kept here so this client file doesn't import server code).
const DEFAULT_HEADLINE = "Buy in bulk, pay less.";
const DEFAULT_TAGLINE = "Pick what you want, or ask us anything in chat.";
const DEFAULT_ACCENT = "#304fff";
const PRESETS = ["#304fff", "#0f766e", "#b4234a", "#7c3aed", "#c2410c", "#111827"];
const HEADLINE_MAX = 60;
const TAGLINE_MAX = 120;
const HERO_MAX = 3;

export type StoreLookInitial = {
  headline: string;
  tagline: string;
  accent: string;
  heroProductIds: string[];
  bannerVersion: string | null;
};

/**
 * How the public store's top looks. `lite` (the setup steps) shows only the words and colour;
 * Settings also has the featured products and the banner photo.
 */
export function StoreLookCard({
  initial,
  products = [],
  storeKey,
  lite = false,
}: {
  initial: StoreLookInitial;
  products?: FinderProduct[];
  /** The store's slug or id, for the banner preview. */
  storeKey: string;
  lite?: boolean;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(updateStoreLookAction, { error: null });
  const [headline, setHeadline] = useState(initial.headline);
  const [tagline, setTagline] = useState(initial.tagline);
  const [accent, setAccent] = useState(initial.accent || DEFAULT_ACCENT);
  const [heroIds, setHeroIds] = useState<string[]>(initial.heroProductIds);
  const [picking, setPicking] = useState(false);
  const [suggesting, startSuggest] = useTransition();
  const [suggestError, setSuggestError] = useState<string | null>(null);

  const byId = new Map(products.map((p) => [p.id, p]));
  const featured = heroIds.map((id) => byId.get(id)).filter((p): p is FinderProduct => Boolean(p));

  function toggleHero(p: FinderProduct) {
    setHeroIds((ids) => (ids.includes(p.id) ? ids.filter((x) => x !== p.id) : ids.length >= HERO_MAX ? ids : [...ids, p.id]));
  }

  function suggest() {
    setSuggestError(null);
    startSuggest(async () => {
      const res = await suggestStoreCopyAction();
      if ("error" in res) setSuggestError(res.error);
      else {
        setHeadline(res.headline);
        setTagline(res.tagline);
      }
    });
  }

  return (
    <div className={lite ? "storeLook" : "prefDivider storeLook"}>
      {!lite && (
        <>
          <h3>Store front</h3>
          <p>What buyers see first on your store link.</p>
        </>
      )}

      <StorePreview
        headline={headline || DEFAULT_HEADLINE}
        tagline={tagline || DEFAULT_TAGLINE}
        accent={accent}
        bannerSrc={!lite && initial.bannerVersion ? `/api/chat/${storeKey}/banner?v=${initial.bannerVersion}` : null}
        photos={featured.map((p) => p.imageId).filter((id): id is string => Boolean(id))}
      />

      <form action={formAction} className="storeLookForm">
        <input type="hidden" name="storeHeroProductIds" value={heroIds.join(",")} />
        <input type="hidden" name="storeAccent" value={accent} />

        <label>
          Headline
          <input
            name="storeHeadline"
            value={headline}
            maxLength={HEADLINE_MAX}
            placeholder={DEFAULT_HEADLINE}
            onChange={(e) => setHeadline(e.target.value)}
          />
        </label>
        <label>
          Short line
          <input
            name="storeTagline"
            value={tagline}
            maxLength={TAGLINE_MAX}
            placeholder={DEFAULT_TAGLINE}
            onChange={(e) => setTagline(e.target.value)}
          />
        </label>
        <div className="storeLookRow">
          <button type="button" className="btn btn-secondary btn-sm" onClick={suggest} disabled={suggesting}>
            <PenLine size={15} aria-hidden />
            {suggesting ? "Writing..." : "Suggest from my products"}
          </button>
          {suggestError && <small role="alert">{suggestError}</small>}
        </div>

        <fieldset className="storeAccent">
          <legend>Button colour</legend>
          <div>
            {PRESETS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Colour ${c}`}
                aria-pressed={accent.toLowerCase() === c}
                style={{ background: c }}
                onClick={() => setAccent(c)}
              />
            ))}
            <label className="storeAccentCustom">
              <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} aria-label="Pick any colour" />
              Other
            </label>
          </div>
        </fieldset>

        {!lite && (
          <div className="storeHero">
            <span className="storeLookLabel">Featured products</span>
            <small>Up to {HERO_MAX}. Their photos sit at the top of your store when there&apos;s no banner.</small>
            {featured.length > 0 && (
              <ul className="storeHeroPicked">
                {featured.map((p) => (
                  <li key={p.id}>
                    <span className="finderPhoto">
                      {p.imageId ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/product-images/${p.imageId}`} alt="" />
                      ) : (
                        <Package size={18} aria-hidden />
                      )}
                    </span>
                    <span>{p.variantLabel ? `${p.name} (${p.variantLabel})` : p.name}</span>
                    <button type="button" aria-label={`Remove ${p.name}`} onClick={() => toggleHero(p)}>
                      <X size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {picking ? (
              <ProductFinder
                products={products}
                pickedIds={new Set(heroIds)}
                onPick={(p) => {
                  toggleHero(p);
                  if (heroIds.length + 1 >= HERO_MAX && !heroIds.includes(p.id)) setPicking(false);
                }}
                onClose={() => setPicking(false)}
              />
            ) : (
              featured.length < HERO_MAX &&
              products.length > 0 && (
                <button type="button" className="link" onClick={() => setPicking(true)}>
                  Choose products
                </button>
              )
            )}
          </div>
        )}

        {state.error && <p role="alert" className="storeLookError">{state.error}</p>}
        <div className="storeLookRow">
          <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>
            {pending ? "Saving..." : "Save store front"}
          </button>
          {state.saved && !pending && <small>Saved.</small>}
        </div>
      </form>

      {!lite && <BannerForm hasBanner={Boolean(initial.bannerVersion)} />}
    </div>
  );
}

function BannerForm({ hasBanner }: { hasBanner: boolean }) {
  const [state, uploadAction, uploading] = useActionState<FormState, FormData>(uploadStoreBannerAction, { error: null });
  const [removeState, removeAction, removing] = useActionState<FormState, FormData>(removeStoreBannerAction, { error: null });
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // A new pick clears the file box once it has uploaded, so the same photo can be picked again.
  useEffect(() => {
    if (state.saved && input.current) input.current.value = "";
  }, [state]);

  return (
    <div className="storeBanner">
      <span className="storeLookLabel">Banner photo</span>
      <small>Optional. A wide photo of your shop or best items, shown instead of the product photos.</small>
      <div className="storeLookRow">
        <form ref={form} action={uploadAction}>
          <label className="btn btn-secondary btn-sm storeBannerPick">
            <ImagePlus size={15} aria-hidden />
            {uploading ? "Uploading..." : hasBanner ? "Change banner" : "Add banner"}
            <input
              ref={input}
              type="file"
              name="banner"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={() => form.current?.requestSubmit()}
            />
          </label>
        </form>
        {hasBanner && (
          <form action={removeAction}>
            <button type="submit" className="btn btn-secondary btn-sm" disabled={removing}>
              <Trash2 size={15} aria-hidden />
              Remove
            </button>
          </form>
        )}
      </div>
      {(state.error || removeState.error) && <p role="alert" className="storeLookError">{state.error || removeState.error}</p>}
    </div>
  );
}

/** A small copy of the store's top, so the owner sees the result before saving. */
function StorePreview({
  headline,
  tagline,
  accent,
  bannerSrc,
  photos,
}: {
  headline: string;
  tagline: string;
  accent: string;
  bannerSrc: string | null;
  photos: string[];
}) {
  return (
    <div className={`storePreview${bannerSrc ? " hasBanner" : ""}`} aria-label="Preview" style={{ "--look": accent } as React.CSSProperties}>
      {bannerSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="storePreviewBanner" src={bannerSrc} alt="" />
      ) : (
        photos.length > 0 && (
          <div className="storePreviewPhotos">
            {photos.map((id) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={id} src={`/api/product-images/${id}`} alt="" />
            ))}
          </div>
        )
      )}
      <div className="storePreviewCopy">
        <b>{headline}</b>
        <span>{tagline}</span>
        <i>Shop collection</i>
      </div>
    </div>
  );
}
