import { prisma } from "@/lib/prisma";
import { isPlaceholderName } from "@/lib/contact-label";
import { tenantDb, transaction } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { sendStaffReply } from "@/lib/inbox";
import { formatMoney } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { initializePayment, isPaystackConfigured, PaystackError } from "@/lib/payments";
import { describeSendFailure } from "@/lib/reply-failures";
import { telegramCanLink } from "@/lib/telegram";
import { ensurePublicToken, trackingUrl } from "@/lib/order-tracking";

export type ShipNoticeResult = { sent: boolean; reason?: string };

/**
 * Tells the customer a shipment has gone out, on the channel they already use with the business.
 *
 * Best-effort by design: the shipment is already saved and stock already moved by the time this
 * runs, so a failed message (WhatsApp/Telegram not configured, API down, no chat on record) must
 * never undo or fail the shipment. The outcome is written to the audit trail either way, and the
 * order page always offers the tracking link to copy and send by hand.
 */
export async function notifyOrderShipped(params: {
  organizationId: string;
  orderId: string;
  shipmentId: string;
  actorId: string;
}): Promise<ShipNoticeResult> {
  const { organizationId, orderId, shipmentId, actorId } = params;

  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { notifyCustomerOnShip: true } });
  if (!org?.notifyCustomerOnShip) return { sent: false, reason: "Customer shipping messages are switched off." };

  const db = tenantDb(organizationId);
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: { reference: true, conversationId: true, customer: { select: { id: true, name: true, phone: true } } },
  });
  const shipment = await db.shipment.findUnique({
    where: { id: shipmentId },
    select: { carrier: true, trackingReference: true, items: { select: { quantity: true } } },
  });
  if (!order || !shipment) return { sent: false, reason: "Order or shipment not found." };

  const audit = (action: string, extra: Record<string, string>) =>
    recordAudit({ organizationId, entity: "Order", entityId: orderId, action, actorId, after: { shipmentId, ...extra } }, db);

  try {
    const conversationId =
      order.conversationId ??
      (await db.conversation.findFirst({ where: { customerId: order.customer.id }, orderBy: { lastMessageAt: "desc" }, select: { id: true } }))?.id;

    if (!conversationId) {
      await audit("SHIP_NOTICE_SKIPPED", { reason: "no conversation with this customer" });
      return { sent: false, reason: "No chat with this customer to send it on." };
    }

    const token = await ensurePublicToken(organizationId, orderId);
    const units = shipment.items.reduce((n, i) => n + i.quantity, 0);
    const first = isPlaceholderName(order.customer.name) ? undefined : order.customer.name?.trim().split(/\s+/)[0];
    const carrierLine = [shipment.carrier, shipment.trackingReference ? `tracking ${shipment.trackingReference}` : null].filter(Boolean).join(", ");
    const body = [
      `${first ? `Hi ${first}, ` : ""}${units} item${units === 1 ? "" : "s"} from your order ${order.reference} ${units === 1 ? "has" : "have"} shipped.`,
      carrierLine,
      // A bare path is no use inside a chat, so the link is only included once APP_URL is configured.
      (process.env.APP_URL ?? "").trim() ? `Follow your order here: ${trackingUrl(organizationId, token)}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    await sendStaffReply({ conversationId, organizationId, to: order.customer.phone, body });
    await audit("SHIP_NOTICE_SENT", { conversationId });
    return { sent: true };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    await audit("SHIP_NOTICE_FAILED", { reason: reason.slice(0, 300) }).catch(() => undefined);
    return { sent: false, reason };
  }
}

/**
 * Sends the customer their payment details the moment their order is confirmed: a Paystack link
 * when Paystack is set up, and/or the business's own payment instructions (bank details). Same
 * best-effort rule as the shipping message — confirming never fails because a message couldn't go
 * out — but staff are told, because otherwise the customer is left waiting to pay.
 */
export async function sendPaymentRequest(params: { organizationId: string; orderId: string; actorId: string }): Promise<ShipNoticeResult> {
  const { organizationId, orderId, actorId } = params;
  const db = tenantDb(organizationId);
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: { reference: true, totalCents: true, conversationId: true, customer: { select: { id: true, name: true, phone: true, phoneKey: true, email: true } } },
  });
  if (!order) return { sent: false, reason: "Order not found." };

  const audit = (action: string, extra: Record<string, string>) =>
    recordAudit({ organizationId, entity: "Order", entityId: orderId, action, actorId, after: extra }, db);
  const giveUp = async (action: string, reason: string) => {
    await audit(action, { reason: reason.slice(0, 300) });
    await transaction(organizationId, (tx) =>
      notify(tx, {
        organizationId,
        userIds: [actorId],
        kind: "PAYMENT_REQUEST_NOT_SENT",
        title: `Send payment details for ${order.reference}`,
        body: `They didn't go out automatically: ${reason}`,
        href: `/orders/${orderId}`,
        dedupeKey: `payment-request:${orderId}`,
      })
    );
    return { sent: false, reason };
  };

  let channel: "WHATSAPP" | "TELEGRAM" | "WEB" = "WHATSAPP";
  try {
    const chat = order.conversationId
      ? await db.conversation.findUnique({ where: { id: order.conversationId }, select: { id: true, channel: true } })
      : await db.conversation.findFirst({ where: { customerId: order.customer.id }, orderBy: { lastMessageAt: "desc" }, select: { id: true, channel: true } });
    const conversationId = chat?.id;
    channel = chat?.channel ?? "WHATSAPP";
    if (!conversationId) return await giveUp("PAYMENT_REQUEST_SKIPPED", "There is no chat with this customer.");

    const instructions = (await prisma.organization.findUnique({ where: { id: organizationId }, select: { paymentInstructions: true } }))?.paymentInstructions?.trim();
    let link: string | undefined;
    if (isPaystackConfigured()) {
      const customerEmail = order.customer.email ?? `${order.customer.phoneKey}@no-email.invalid`;
      // If Paystack is down, bank details can still go out on their own.
      link = await initializePayment({ organizationId, orderId, amountCents: order.totalCents, customerEmail })
        .then((p) => p.authorizationUrl)
        .catch((err) => {
          if (!instructions) throw err;
          return undefined;
        });
    }
    if (!link && !instructions) return await giveUp("PAYMENT_REQUEST_SKIPPED", "Add your bank details under Operations > Settings.");

    const telegramButton = channel === "TELEGRAM" && telegramCanLink(link);
    const first = isPlaceholderName(order.customer.name) ? undefined : order.customer.name?.trim().split(/\s+/)[0];
    const body = [
      `${first ? `Hi ${first}, your` : "Your"} order ${order.reference} is confirmed. Total: ${formatMoney(order.totalCents)}.`,
      link && !telegramButton ? `Pay here: ${link}` : "",
      instructions ? `${link ? "Or pay" : "Pay"} using these details:\n${instructions}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    // On the store chat the details sit on a payment card with a Copy button, so the text stays short.
    const web = channel === "WEB";
    await sendStaffReply({
      conversationId,
      organizationId,
      to: order.customer.phone,
      body: web ? `${first ? `Hi ${first}, your` : "Your"} order ${order.reference} is confirmed. Here's how to pay.` : body,
      // Telegram gets the same card as a "Pay now" button (see telegramMarkup).
      cards: web || channel === "TELEGRAM"
        ? [{ kind: "payment", reference: order.reference, amountText: formatMoney(order.totalCents), ...(instructions ? { details: instructions } : {}), ...(link ? { payUrl: link } : {}) }]
        : undefined,
    });
    await audit("PAYMENT_REQUEST_SENT", { conversationId });
    return { sent: true };
  } catch (err) {
    // The raw error is for the log; staff are told in plain words what to do.
    console.error("[Payment request] Could not send payment details:", err);
    const reason =
      err instanceof PaystackError
        ? "Paystack couldn't start the payment. Check your Paystack key, or add bank details under Operations > Settings."
        : describeSendFailure(err, channel);
    return giveUp("PAYMENT_REQUEST_FAILED", reason);
  }
}
