"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Package, Plus, ShoppingBag } from "lucide-react";
import type { MessageCard, ProductCardItem } from "@/lib/message-cards";
import type { WebChatProductView } from "@/lib/web-chat";

/**
 * Cards under an assistant message in the store chat. The figures on them were fixed by the
 * server when the reply was written; taps act on the live catalogue (what is in stock now).
 */
export function ChatCards({
  cards,
  orgId,
  findProduct,
  bagQty,
  onOpen,
  onAdd,
  onChoice,
  choicesActive,
}: {
  cards: MessageCard[];
  orgId: string;
  findProduct: (id: string) => WebChatProductView | undefined;
  bagQty: (id: string) => number;
  onOpen: (p: WebChatProductView) => void;
  onAdd: (p: WebChatProductView) => void;
  onChoice: (text: string) => void;
  /** Quick answers only work on the newest message; older ones would answer an old question. */
  choicesActive: boolean;
}) {
  return (
    <div className="chatCards">
      {cards.map((card, i) => {
        if (card.kind === "products")
          return (
            <ProductCards
              key={i}
              items={card.items}
              orgId={orgId}
              findProduct={findProduct}
              bagQty={bagQty}
              onOpen={onOpen}
              onAdd={onAdd}
            />
          );
        if (card.kind === "order") return <OrderCard key={i} card={card} />;
        if (card.kind === "payment") return <PaymentCard key={i} card={card} />;
        if (!choicesActive) return null;
        return (
          <div key={i} className="chatChoices" role="group" aria-label="Quick answers">
            {card.options.map((o) => (
              <button type="button" key={o} onClick={() => onChoice(o)}>
                {o}
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function ProductCards({
  items,
  orgId,
  findProduct,
  bagQty,
  onOpen,
  onAdd,
}: {
  items: ProductCardItem[];
  orgId: string;
  findProduct: (id: string) => WebChatProductView | undefined;
  bagQty: (id: string) => number;
  onOpen: (p: WebChatProductView) => void;
  onAdd: (p: WebChatProductView) => void;
}) {
  return (
    <div className={items.length > 1 ? "cardRail" : "cardSingle"}>
      {items.map((item) => {
        const live = findProduct(item.productId);
        const canBuy = Boolean(live && live.stock >= live.moq);
        const inBag = bagQty(item.productId);
        return (
          <article className="chatProduct" key={item.productId}>
            <button
              type="button"
              className="chatProductOpen"
              disabled={!live}
              onClick={() => live && onOpen(live)}
              aria-label={`View ${item.name}`}
            >
              <span className="chatProductPhoto">
                {item.imageId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/chat/${orgId}/product-images/${item.imageId}`} alt="" loading="lazy" />
                ) : (
                  <Package aria-hidden />
                )}
              </span>
              <span className="chatProductText">
                <b>{item.name}</b>
                {item.option && <small>{item.option}</small>}
                <span className="chatProductPrice">{item.priceText}</span>
                <small className={item.stockText === "Sold out" ? "soldOut" : undefined}>{item.stockText}</small>
              </span>
            </button>
            {live && item.choose && (
              <button type="button" className="chatProductAdd" onClick={() => onOpen(live)}>
                Choose
              </button>
            )}
            {live && !item.choose && (
              <button
                type="button"
                className="chatProductAdd"
                disabled={!canBuy}
                aria-pressed={inBag > 0}
                onClick={() => onAdd(live)}
              >
                {inBag > 0 ? <Check aria-hidden /> : <Plus aria-hidden />}
                {!canBuy ? "Sold out" : inBag > 0 ? `${inBag} in bag` : "Add to bag"}
              </button>
            )}
          </article>
        );
      })}
    </div>
  );
}

function OrderCard({ card }: { card: Extract<MessageCard, { kind: "order" }> }) {
  const status = card.status.charAt(0).toUpperCase() + card.status.slice(1);
  return (
    <article className="chatOrder">
      <header>
        <span className="chatOrderIcon">
          <ShoppingBag aria-hidden />
        </span>
        <span>
          <b>{card.reference}</b>
          <small>{status}</small>
        </span>
      </header>
      <ul>
        {card.lines.slice(0, 6).map((l) => (
          <li key={l}>{l}</li>
        ))}
        {card.lines.length > 6 && <li>and {card.lines.length - 6} more</li>}
      </ul>
      <div className="chatOrderTotal">
        <span>Total</span>
        <b>{card.totalText}</b>
      </div>
      {card.trackUrl && (
        <a className="chatCardAction" href={card.trackUrl} target="_blank" rel="noreferrer">
          Track order <ExternalLink aria-hidden />
        </a>
      )}
    </article>
  );
}

function PaymentCard({ card }: { card: Extract<MessageCard, { kind: "payment" }> }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    if (!card.details) return;
    try {
      await navigator.clipboard.writeText(card.details);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked: the details are still on screen to copy by hand.
    }
  }
  return (
    <article className="chatPay">
      <small>Pay for {card.reference}</small>
      <b className="chatPayAmount">{card.amountText}</b>
      {card.payUrl && (
        <a className="chatCardAction primary" href={card.payUrl} target="_blank" rel="noreferrer">
          Pay now <ExternalLink aria-hidden />
        </a>
      )}
      {card.details && (
        <div className="chatPayDetails">
          <p>{card.details}</p>
          <button type="button" onClick={copy}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? "Copied" : "Copy details"}
          </button>
        </div>
      )}
      <small>Send your receipt here once you have paid.</small>
    </article>
  );
}
