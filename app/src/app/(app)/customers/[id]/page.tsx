import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderStatus } from "@prisma/client";
import {
  ArrowLeft,
  Check,
  Merge,
  MessageCircle,
  Plus,
  RotateCcw,
  ShoppingBag,
  Star,
  Trash2,
  Wallet,
} from "lucide-react";
import { Avatar } from "@/components/avatar";
import { auth } from "@/lib/auth";
import { EMPTY_BALANCE, getCustomerBalances } from "@/lib/balances";
import { findPossibleDuplicates } from "@/lib/customers";
import { tenantDb } from "@/lib/db";
import { formatDateTime, formatMoney } from "@/lib/format";
import {
  removeAddressAction,
  setDefaultAddressAction,
  undoMergeAction,
} from "../actions";
import { AddAddressForm, ContactCardDetails } from "./customer-forms";
import { CustomerProfileTabs } from "./customer-profile-tabs";
import "../customers.css";

const ACTIVITY_LABEL: Record<string, string> = {
  CUSTOMER_CREATED: "Customer added",
  CUSTOMER_UPDATED: "Details updated",
  ADDRESS_ADDED: "Address added",
  ADDRESS_REMOVED: "Address removed",
  DEFAULT_ADDRESS_CHANGED: "Default address changed",
  CUSTOM_PRICE_SET: "Agreed price set",
  CUSTOM_PRICE_REMOVED: "Agreed price removed",
  CUSTOMER_MERGED_INTO: "Merged into another customer",
  CUSTOMER_MERGED_FROM: "Another customer was merged in",
  CUSTOMER_MERGE_UNDONE: "Merge undone",
};

const ORDER_STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  CONFIRMED: "Confirmed",
  PAID: "Paid",
  PARTIALLY_FULFILLED: "Part-shipped",
  FULFILLED: "Fulfilled",
  CANCELLED: "Cancelled",
};

const RETURN_STATUS_LABEL: Record<string, string> = {
  REQUESTED: "Return requested",
  APPROVED: "Approved",
  RECEIVED: "Received",
  REJECTED: "Rejected",
};

const REFUND_STATUS_LABEL: Record<string, string> = {
  NONE: "No refund",
  PENDING: "Refund due",
  REFUNDED: "Refunded",
};

const COMMITTED_STATUSES = new Set<OrderStatus>([
  OrderStatus.CONFIRMED,
  OrderStatus.PAID,
  OrderStatus.PARTIALLY_FULFILLED,
  OrderStatus.FULFILLED,
]);

export const metadata = { title: "Customer" };

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const db = tenantDb(organizationId);

  const [customer, organization] = await Promise.all([
    db.customer.findFirst({ where: { id, organizationId } }),
    db.organization.findUnique({
      where: { id: organizationId },
      select: { name: true },
    }),
  ]);
  if (!customer) notFound();

  const isOwner = session!.user.role === "OWNER";
  const [merges, mergedInto] = await Promise.all([
    db.customerMerge.findMany({
      where: { organizationId, targetId: customer.id },
      include: { source: true },
      orderBy: { performedAt: "desc" },
    }),
    customer.mergedIntoId
      ? db.customer.findUnique({ where: { id: customer.mergedIntoId } })
      : null,
  ]);
  const archivedBy = mergedInto
    ? await db.customerMerge.findFirst({
        where: { organizationId, sourceId: customer.id, undoneAt: null },
      })
    : null;

  const [
    balances,
    orders,
    returns,
    conversations,
    addresses,
    agreedPrices,
    products,
    duplicates,
    activity,
    otherCustomersCount,
  ] = await Promise.all([
    getCustomerBalances(organizationId, [customer.id]),
    db.order.findMany({
      where: { organizationId, customerId: customer.id },
      orderBy: { createdAt: "desc" },
    }),
    db.orderReturn.findMany({
      where: { organizationId, customerId: customer.id },
      include: { order: true },
      orderBy: { createdAt: "desc" },
    }),
    db.conversation.findMany({
      where: { organizationId, customerId: customer.id },
      orderBy: { lastMessageAt: "desc" },
    }),
    db.customerAddress.findMany({
      where: { customerId: customer.id },
      orderBy: { createdAt: "asc" },
    }),
    db.customerPrice.findMany({
      where: { customerId: customer.id },
      include: {
        product: {
          include: {
            images: { orderBy: { position: "asc" }, take: 1, select: { id: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    isOwner
      ? db.product.findMany({
          where: { organizationId, active: true },
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
    findPossibleDuplicates(organizationId, customer.id),
    db.auditLog.findMany({
      where: { organizationId, entity: "Customer", entityId: customer.id },
      include: { actor: true },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    isOwner && !mergedInto
      ? db.customer.count({
          where: { organizationId, id: { not: customer.id }, mergedIntoId: null },
        })
      : Promise.resolve(0),
  ]);

  const balance = balances.get(customer.id) ?? EMPTY_BALANCE;
  const orderValueCents = orders
    .filter((o) => COMMITTED_STATUSES.has(o.status))
    .reduce((sum, o) => sum + o.totalCents, 0);

  const activeMerge = merges.find((m) => !m.undoneAt);
  const latestConversation = conversations[0];

  // Activity rows show the day only ("Dec 12"), with the year only when it isn't this year.
  const thisYear = new Date().getFullYear();
  const dayLabel = (d: Date) =>
    new Intl.DateTimeFormat("en", {
      month: "short",
      day: "numeric",
      ...(d.getFullYear() !== thisYear ? { year: "numeric" } : {}),
    }).format(d);
  const CHANNEL_LABEL: Record<string, string> = { WHATSAPP: "WhatsApp chat", TELEGRAM: "Telegram chat", WEB: "Web chat" };
  const CHAT_STATUS_LABEL: Record<string, string> = {
    NEW: "New",
    AI_HANDLING: "AI is replying",
    AWAITING_STAFF: "Waiting for your reply",
    RESOLVED: "Resolved",
  };
  const contactLabel = customer.phone.startsWith("web_")
    ? "Web chat visitor"
    : customer.phone.startsWith("tg_")
      ? "Telegram user"
      : customer.phone;

  const orderEvents = orders.map((o) => ({
    id: o.id,
    reference: o.reference,
    statusLabel: ORDER_STATUS_LABEL[o.status] ?? o.status,
    timeLabel: dayLabel(o.createdAt),
    amountLabel: formatMoney(o.totalCents, o.currency),
    timestamp: o.createdAt.getTime(),
  }));

  const returnEvents = returns.map((r) => ({
    id: r.id,
    orderId: r.orderId,
    reference: r.reference,
    orderReference: r.order.reference,
    statusLabel: RETURN_STATUS_LABEL[r.status] ?? r.status,
    refundLabel:
      r.status === "REJECTED" || r.status === "REQUESTED"
        ? "Return"
        : REFUND_STATUS_LABEL[r.refundStatus] ?? r.refundStatus,
    timeLabel: dayLabel(r.createdAt),
    amountLabel: formatMoney(r.refundCents, r.order.currency),
    timestamp: r.createdAt.getTime(),
  }));

  const chatEvents = conversations.map((c) => ({
    id: c.id,
    channelLabel: CHANNEL_LABEL[c.channel] ?? "Chat",
    statusLabel: CHAT_STATUS_LABEL[c.status] ?? c.status,
    timeLabel: dayLabel(c.lastMessageAt),
    timestamp: c.lastMessageAt.getTime(),
  }));

  const auditEvents = activity.map((entry) => ({
    id: entry.id,
    label: ACTIVITY_LABEL[entry.action] ?? entry.action,
    actorLabel: entry.actor?.name ?? "System",
    timeLabel: dayLabel(entry.createdAt),
    timestamp: entry.createdAt.getTime(),
  }));

  const priceRows = agreedPrices.map((p) => ({
    id: p.id,
    productId: p.productId,
    productName: p.product.name,
    productSku: p.product.sku,
    imageId: p.product.images[0]?.id ?? null,
    listPriceLabel: formatMoney(p.product.priceCents),
    agreedPriceLabel: formatMoney(p.priceCents),
  }));

  const productOptions = products.map((p) => ({
    id: p.id,
    label: `${p.name}, ${p.sku}`,
    priceNaira: p.priceCents / 100,
  }));

  return (
    <div className="crm">
      <Link href="/customers" className="orderBack">
        <ArrowLeft size={16} />
        Customers
      </Link>

      <div className="between heading" style={{ marginBottom: 22 }}>
        <span className="crmPerson">
          <Avatar name={customer.name ?? customer.phone} size="lg" />
          <span>
            <b>{customer.name ?? "Unnamed"}</b>
            <small>
              {contactLabel}
              {customer.email ? `, ${customer.email}` : ""}
            </small>
          </span>
        </span>
        <div className="tools crmHeadTools">
          <Link
            href={latestConversation ? `/inbox/${latestConversation.id}` : "/inbox"}
            className="btn"
          >
            <MessageCircle />
            Message
          </Link>
          <Link href={`/orders/new?customerId=${customer.id}`} className="btn primary">
            <Plus />
            New order
          </Link>
        </div>
      </div>

      {mergedInto && (
        <section className="card padded crmBanner">
          <p>
            This record was merged into{" "}
            <Link href={`/customers/${mergedInto.id}`} className="link">
              {mergedInto.name ?? mergedInto.phone}
            </Link>{" "}
            on {formatDateTime(customer.mergedAt!)}. Its orders, conversations and
            messages from {customer.phone} now sit with them.
          </p>
          {isOwner && archivedBy && (
            <form
              action={undoMergeAction.bind(null, archivedBy.id, customer.id)}
              style={{ marginTop: 10 }}
            >
              <button type="submit" className="link">
                <RotateCcw size={15} />
                Undo this merge
              </button>
            </form>
          )}
        </section>
      )}

      {duplicates.length > 0 && !mergedInto && (
        <section className="privateNote crmBanner" style={{ margin: "0 0 20px" }}>
          <h2>Possible duplicate customers</h2>
          <p style={{ color: "#604016" }}>
            These might be the same person. Nothing merges automatically.
          </p>
          <ul>
            {duplicates.map((d) => (
              <li key={d.customer.id} style={{ marginTop: 6 }}>
                <Link href={`/customers/${d.customer.id}`} className="link">
                  {d.customer.name ?? "Unnamed"} ({d.customer.phone})
                </Link>{" "}
                <small style={{ display: "inline", color: "#604016" }}>
                  ({d.reasons.join("; ")})
                </small>
                {isOwner && (
                  <>
                    {" "}
                    <Link
                      href={`/customers/${customer.id}/merge?with=${d.customer.id}`}
                      className="link"
                    >
                      Review merge
                    </Link>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="crmMetrics card">
        <div>
          <span className="bubble b0">
            <ShoppingBag size={20} />
          </span>
          <div>
            <small>Order value</small>
            <b>{formatMoney(orderValueCents)}</b>
          </div>
        </div>
        <div>
          <span className="bubble b1">
            <Wallet size={20} />
          </span>
          <div>
            <small>Owes us</small>
            <b>{formatMoney(balance.outstandingCents)}</b>
          </div>
        </div>
        {balance.refundDueCents > 0 && (
          <div>
            <span className="bubble b2">
              <RotateCcw size={20} />
            </span>
            <div>
              <small>We owe</small>
              <b>{formatMoney(balance.refundDueCents)}</b>
            </div>
          </div>
        )}
        {balance.cashReceivedCents > 0 && (
          <div>
            <span className="bubble b3">
              <Check size={20} />
            </span>
            <div>
              <small>Net cash received</small>
              <b>{formatMoney(balance.cashReceivedCents)}</b>
            </div>
          </div>
        )}
      </div>

      {balance.refundRequestedCents > 0 && (
        <p style={{ marginBottom: 16 }}>
          A further {formatMoney(balance.refundRequestedCents)} is on returns still
          awaiting the owner&apos;s decision.
        </p>
      )}

      <div className="crmColumns">
        <CustomerProfileTabs
          customerId={customer.id}
          customerName={customer.name}
          customerEmail={customer.email}
          customerNotes={customer.notes}
          shopName={organization?.name ?? "Store"}
          dueLabel={formatMoney(balance.outstandingCents)}
          refundLabel={formatMoney(balance.refundDueCents)}
          refundedLabel={formatMoney(balance.refundedCents)}
          isOwner={isOwner}
          orders={orderEvents}
          returns={returnEvents}
          chats={chatEvents}
          auditEvents={auditEvents}
          agreedPrices={priceRows}
          products={productOptions}
        />

        <div className="crmSide">
          <section className="card padded">
            <ContactCardDetails
              customerId={customer.id}
              name={customer.name}
              email={customer.email}
              notes={customer.notes}
            />
            {activeMerge && (
              <>
                <small>
                  Archived: {activeMerge.source.name ?? activeMerge.source.phone} (
                  {activeMerge.source.phone})
                </small>
                {isOwner && (
                  <form
                    action={undoMergeAction.bind(null, activeMerge.id, customer.id)}
                    className="inlineAction"
                  >
                    <button type="submit" className="link">
                      <RotateCcw />
                      Undo merge
                    </button>
                  </form>
                )}
              </>
            )}
            {isOwner && !mergedInto && (duplicates.length > 0 || otherCustomersCount > 0) && (
              <Link
                href={
                  duplicates.length > 0
                    ? `/customers/${customer.id}/merge?with=${duplicates[0].customer.id}`
                    : `/customers/${customer.id}/merge`
                }
                className="link"
              >
                <Merge />
                {duplicates.length > 0 ? "Review possible duplicate" : "Merge customers"}
              </Link>
            )}
          </section>

          <section className="card padded">
            <h2>Delivery addresses</h2>
            {addresses.map((a) => (
              <div className="between" key={a.id}>
                <span>
                  {a.label ? `${a.label}: ` : ""}
                  {a.text}
                  {a.isDefault && <small>Default address</small>}
                </span>
                {!a.isDefault && (
                  <form
                    action={setDefaultAddressAction.bind(null, customer.id, a.id)}
                    className="inlineAction"
                  >
                    <button
                      type="submit"
                      aria-label="Make default"
                      title="Make default"
                    >
                      <Star />
                    </button>
                  </form>
                )}
                <form
                  action={removeAddressAction.bind(null, customer.id, a.id)}
                  className="inlineAction"
                >
                  <button
                    type="submit"
                    aria-label="Remove address"
                    title="Remove address"
                  >
                    <Trash2 />
                  </button>
                </form>
              </div>
            ))}
            <AddAddressForm customerId={customer.id} />
          </section>

          {merges.length > 0 && (
            <section className="card padded">
              <h2>Merge history</h2>
              {merges.map((m) => (
                <div className="between" key={m.id}>
                  <span>
                    {m.source.name ?? m.source.phone} ({m.source.phone})
                    {m.undoneAt ? " (undone)" : ""}
                    <small>{formatDateTime(m.undoneAt ?? m.performedAt)}</small>
                    {m.note && <small>{m.note}</small>}
                  </span>
                  {isOwner && !m.undoneAt && (
                    <form
                      action={undoMergeAction.bind(null, m.id, customer.id)}
                      className="inlineAction"
                    >
                      <button type="submit" className="link">
                        Undo
                      </button>
                    </form>
                  )}
                </div>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
