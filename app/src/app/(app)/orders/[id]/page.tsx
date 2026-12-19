import { contactLabel, customerLabel } from "@/lib/contact-label";
import Link from "next/link";
import { groupedNames, nameKey, optionText } from "@/lib/product-options";
import { withOption } from "@/lib/product-options";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Clock3,
  MessageCircle,
  Package,
  Plus,
  RotateCcw,
  Truck,
  Wallet,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { ensurePublicToken } from "@/lib/order-tracking";
import { getStockByProduct } from "@/lib/stock";
import { formatDateTime, formatMoney, listInWords } from "@/lib/format";
import { getReturnableQuantities } from "@/lib/returns";
import { findDuplicateOrders } from "@/lib/orders";
import { listOrganizationMembers } from "@/lib/membership";
import { Avatar } from "@/components/avatar";
import { OrderStepper } from "@/components/order-stepper";
import {
  OrderStatusBadge,
  RefundStatusBadge,
  ReturnStatusBadge,
} from "@/components/status-badge";
import { AssigneeControl } from "@/components/assignee-control";
import { PrintButton } from "@/components/print-button";
import { ProductPhoto } from "@/components/dispatch/orders/product-photo";
import { removeOrderItemAction } from "../actions";
import { OrderActions } from "./order-actions";
import { OrderDetailsForm, QuantityForm } from "./order-edit-forms";
import { CloseShortForm, ShipForm } from "./fulfilment-ui";
import { AmendOrderForm } from "./amend-ui";
import { AddItemForm } from "./add-item-form";
import { RequestReturnForm, ReturnActions } from "./returns-ui";
import { TrackingLink } from "./tracking-link";
import { PaymentLinkButton } from "./payment-link-button";
import "@/components/dispatch/orders/orders.css";
import { BackLink } from "@/components/back-link";

const AUDIT_ACTION_LABEL: Record<string, string> = {
  ORDER_DRAFTED: "Order drafted",
  ORDER_CONFIRMED: "Order confirmed, stock reserved",
  PAYMENT_MARKED_PAID: "Marked as paid",
  PAYMENT_RECORDED: "Payment recorded",
  ORDER_FULFILLED: "Fully shipped, order fulfilled",
  ORDER_PARTIALLY_SHIPPED: "Part of the order shipped",
  ORDER_CLOSED_SHORT: "Closed short, unshipped items refunded",
  ORDER_AMENDED: "Order amended",
  ORDER_CANCELLED: "Order cancelled",
  ORDER_ITEM_QUANTITY_CHANGED: "Item quantity changed",
  ORDER_DETAILS_UPDATED: "Delivery address / notes updated",
  RETURN_REQUESTED: "Return requested",
  RETURN_APPROVED: "Return approved",
  RETURN_REJECTED: "Return rejected",
  RETURN_RECEIVED: "Returned goods received into stock",
  REFUND_PAID: "Refund paid to customer",
  REFUND_REQUESTED_PROVIDER: "Refund requested from the payment provider",
  SHIP_NOTICE_SENT: "Shipping message sent to the customer",
  SHIP_NOTICE_SKIPPED: "No shipping message sent (no chat with this customer)",
  SHIP_NOTICE_FAILED:
    "Shipping message not sent. Send the status link by hand.",
  ORDER_ASSIGNED: "Assigned",
  ORDER_UNASSIGNED: "Unassigned",
  PAYMENT_REQUEST_SENT: "Payment details sent to the customer",
  PAYMENT_REQUEST_SKIPPED: "Payment details not sent",
  PAYMENT_REQUEST_FAILED: "Payment details failed to send",
  PAYMENT_VERIFIED: "Payment verified",
};

/** Any action without a label still reads as words, never as ORDER_SOMETHING. */
function auditLabel(action: string) {
  const known = AUDIT_ACTION_LABEL[action];
  if (known) return known;
  const words = action.toLowerCase().replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const metadata = { title: "Order" };

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const db = tenantDb(organizationId);

  const [order, org] = await Promise.all([
    db.order.findFirst({
      where: { id, organizationId },
      include: {
        customer: { include: { addresses: { orderBy: { createdAt: "asc" } } } },
        conversation: true,
        createdBy: { select: { name: true } },
        items: {
          include: {
            product: {
              include: {
                images: {
                  select: { id: true },
                  orderBy: { position: "asc" },
                  take: 1,
                },
              },
            },
          },
          orderBy: { createdAt: "asc" },
        },
        payments: {
          include: { recordedBy: true },
          orderBy: { createdAt: "asc" },
        },
      },
    }),
    db.organization.findUnique({
      where: { id: organizationId },
      select: { name: true },
    }),
  ]);
  if (!order) notFound();

  const paidCents = order.payments.reduce((sum, p) => sum + p.amountCents, 0);
  const balanceCents =
    order.status === "DRAFT" || order.status === "CANCELLED"
      ? 0
      : Math.max(0, order.totalCents - paidCents);

  const isOwner = session!.user.role === "OWNER";
  const duplicates =
    order.status === "DRAFT"
      ? await findDuplicateOrders(organizationId, order.id, db)
      : [];
  const [returns, returnable] = await Promise.all([
    db.orderReturn.findMany({
      where: { orderId: order.id, organizationId },
      include: {
        requestedBy: true,
        decidedBy: true,
        items: { include: { orderItem: { include: { product: true } } } },
      },
      orderBy: { createdAt: "asc" },
    }),
    getReturnableQuantities(order.id, db),
  ]);
  const returnableLines = order.items.map((item) => ({
    orderItemId: item.id,
    label: withOption(item.product.name, item.variantLabel),
    sku: item.product.sku,
    returnable: returnable.get(item.id) ?? 0,
    unit: item.product.unit,
  }));
  const canRequestReturn =
    (order.status === "FULFILLED" || order.status === "PARTIALLY_FULFILLED") &&
    returnableLines.some((l) => l.returnable > 0);

  const shipments = await db.shipment.findMany({
    where: { orderId: order.id, organizationId },
    include: {
      items: { include: { orderItem: { include: { product: true } } } },
    },
    orderBy: { createdAt: "asc" },
  });
  const trackingPath =
    order.status !== "DRAFT" && order.status !== "CANCELLED"
      ? `/track/${organizationId}/${await ensurePublicToken(organizationId, order.id)}`
      : null;
  const shippedByItem = new Map<string, number>();
  for (const sh of shipments) {
    for (const it of sh.items) {
      shippedByItem.set(
        it.orderItemId,
        (shippedByItem.get(it.orderItemId) ?? 0) + it.quantity,
      );
    }
  }
  const shipLines = order.items.map((item) => ({
    orderItemId: item.id,
    label: withOption(item.product.name, item.variantLabel),
    sku: item.product.sku,
    ordered: item.quantity,
    shipped: shippedByItem.get(item.id) ?? 0,
    unit: item.product.unit,
  }));
  const unshippedUnits = shipLines.reduce(
    (sum, l) => sum + (l.ordered - l.shipped),
    0,
  );
  const unshippedValue = order.items.reduce(
    (sum, item) =>
      sum +
      (item.quantity - (shippedByItem.get(item.id) ?? 0)) * item.unitPriceCents,
    0,
  );
  const canShip =
    order.status === "PAID" || order.status === "PARTIALLY_FULFILLED";

  const [auditLog, activeProducts, stockMap, members] = await Promise.all([
    db.auditLog.findMany({
      where: { organizationId, entity: "Order", entityId: order.id },
      include: { actor: true },
      orderBy: { createdAt: "asc" },
    }),
    order.status === "DRAFT" || order.status === "CONFIRMED"
      ? db.product.findMany({
          where: { organizationId, active: true },
          include: { images: { select: { id: true }, orderBy: { position: "asc" }, take: 1 } },
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
    order.status === "DRAFT" || order.status === "CONFIRMED"
      ? getStockByProduct(organizationId, db)
      : Promise.resolve(new Map()),
    listOrganizationMembers(organizationId),
  ]);

  const grouped = groupedNames(activeProducts);
  const productOptions = activeProducts.map((p) => {
    return {
      id: p.id,
      name: p.name,
      sku: p.sku,
      imageId: p.images[0]?.id ?? null,
      variantLabel: grouped.has(nameKey(p.name)) ? optionText(p.variantAttributes) : null,
      priceCents: p.priceCents,
      moq: p.moq,
      stock: stockMap.get(p.id) ?? 0,
    };
  });

  // Where the order came from, so staff can check the chat before confirming.
  const channelName =
    order.conversation?.channel === "TELEGRAM"
      ? "Telegram chat"
      : order.conversation?.channel === "WEB"
        ? "store chat"
        : order.conversation
          ? "WhatsApp chat"
          : null;
  const source = channelName
    ? `From ${channelName}`
    : order.createdBy?.name
      ? `Added by ${order.createdBy.name}`
      : "Added by hand";

  return (
    <div className="orderUI">
      <BackLink href="/orders" className="orderBack">
        <ArrowLeft size={16} />
        All orders
      </BackLink>

      <div className="between orderTitle">
        <h1>
          {order.reference}
          {/* The progress bar below already says the stage; only a cancelled order needs a badge. */}
          {order.status === "CANCELLED" && <OrderStatusBadge status={order.status} />}
        </h1>
        <div className="tools">
          <OrderActions
            orderId={order.id}
            status={order.status}
            isOwner={isOwner}
            duplicateOf={duplicates.map((d) => d.reference)}
            extra={<PrintButton label="Invoice" />}
          />
        </div>
      </div>

      <div className="orderWho">
        <Link href={`/customers/${order.customer.id}`} className="orderBuyer">
          <Avatar name={order.customer.name ?? order.customer.phone} />
          <span>
            <b>{order.customer.name ?? contactLabel(order.customer.phone)}</b>
            <small>
              {source}, {formatDateTime(order.createdAt)}
            </small>
          </span>
        </Link>
        {order.conversation && (
          <Link href={`/inbox/${order.conversation.id}`} className="btn btn-sm orderChat">
            <MessageCircle size={16} />
            Chat
          </Link>
        )}
      </div>

      <OrderStepper status={order.status} />

      {order.status === "DRAFT" && duplicates.length > 0 && (
        <p role="status" className="orderRepeat">
          Possible repeat of {listInWords(duplicates.map((d) => d.reference))}: same customer and items in the
          last day. Check before confirming.
        </p>
      )}

      <div className="orderGrid">
        <div className="orderStack">
          <section className="card">
            <h2>
              <Package />
              Order items
            </h2>
            {order.items.map((item) => {
              const shipped = shippedByItem.get(item.id) ?? 0;
              return (
                <div className="itemRow" key={item.id}>
                  <ProductPhoto
                    imageId={item.product.images[0]?.id}
                    name={item.product.name}
                  />
                  <div className="itemMain">
                    <b>{withOption(item.product.name, item.variantLabel)}</b>
                    <small>
                      {item.quantity} × {formatMoney(item.unitPriceCents, order.currency)}
                      {shipped > 0 && `, ${shipped} shipped`}
                    </small>
                  </div>
                  <b className="itemTotal">
                    {formatMoney(item.unitPriceCents * item.quantity, order.currency)}
                  </b>
                  {order.status === "DRAFT" && (
                    <details className="itemEdit">
                      <summary>Edit</summary>
                      <div className="lineEditBody">
                      <QuantityForm
                        orderId={order.id}
                        orderItemId={item.id}
                        quantity={item.quantity}
                        moq={item.product.moq}
                      />
                      <form
                        action={removeOrderItemAction.bind(
                          null,
                          order.id,
                          item.id,
                        )}
                      >
                        <button type="submit" className="lineRemove">
                          Remove
                        </button>
                      </form>
                      </div>
                    </details>
                  )}
                </div>
              );
            })}
            <div className="between orderSum">
              Order total
              <strong>{formatMoney(order.totalCents, order.currency)}</strong>
            </div>

            {order.status === "DRAFT" && (
              <details className="addItem">
                <summary>
                  <span>
                    <Plus size={16} /> Add item
                  </span>
                </summary>
                <AddItemForm orderId={order.id} products={productOptions} />
              </details>
            )}

            {order.status === "CONFIRMED" && (
              <details className="disclosure">
                <summary>Change quantities or add a product</summary>
                <AmendOrderForm
                  orderId={order.id}
                  lines={order.items.map((item) => ({
                    orderItemId: item.id,
                    label: withOption(item.product.name, item.variantLabel),
                    sku: item.product.sku,
                    quantity: item.quantity,
                    moq: item.product.moq,
                  }))}
                  products={productOptions}
                />
              </details>
            )}
          </section>

          {order.status !== "DRAFT" && (
            <section className="card">
              <h2>
                <Wallet />
                Payments
              </h2>
              <div className="payMeter">
                <div className="between">
                  <b>{formatMoney(paidCents, order.currency)} paid</b>
                  <span>
                    {formatMoney(balanceCents, order.currency)} due
                    {paidCents > order.totalCents && (
                      <span className="ml-2 rounded-full bg-[#fff3df] px-2 py-0.5 text-xs font-medium text-[#ab6206]">
                        Overpaid by{" "}
                        {formatMoney(
                          paidCents - order.totalCents,
                          order.currency,
                        )}
                      </span>
                    )}
                  </span>
                </div>
                <progress
                  max={Math.max(1, order.totalCents)}
                  value={Math.min(paidCents, order.totalCents)}
                />
              </div>
              {order.payments.length === 0 ? (
                <small>Nothing paid yet.</small>
              ) : (
                order.payments.map((p) => (
                  <div key={p.id} className="between">
                    <span>
                      {p.method === "PROVIDER"
                        ? "Paystack"
                        : "Cash / transfer"}
                      <small>
                        {formatDateTime(p.createdAt)},{" "}
                        {p.recordedBy?.name ??
                          (p.method === "PROVIDER"
                            ? "Verified automatically"
                            : "-")}
                      </small>
                    </span>
                    <b>{formatMoney(p.amountCents, p.currency)}</b>
                  </div>
                ))
              )}
              {order.status === "CONFIRMED" && (
                <div className="tools">
                  <PaymentLinkButton orderId={order.id} />
                </div>
              )}
            </section>
          )}

          {(canShip || shipments.length > 0) && (
            <section className="card">
              <h2>
                <Truck />
                Shipments
              </h2>
              {canShip && <ShipForm orderId={order.id} lines={shipLines} />}
              {trackingPath && <TrackingLink path={trackingPath} />}
              {order.status === "PARTIALLY_FULFILLED" &&
                (isOwner ? (
                  <CloseShortForm
                    orderId={order.id}
                    unshippedLabel={`${unshippedUnits} unit${unshippedUnits === 1 ? "" : "s"}, ${formatMoney(unshippedValue, order.currency)}`}
                  />
                ) : (
                  <small>
                    Only an owner can close an order short.
                  </small>
                ))}
              {shipments.map((sh) => (
                <div key={sh.id} className="border-t border-[#e5e7ee] pt-3">
                  <b>
                    {sh.reference}
                    {(sh.carrier || sh.trackingReference) && (
                      <>
                        {", "}
                        {sh.carrier ?? ""}
                        {sh.carrier && sh.trackingReference ? ", " : ""}
                        {sh.trackingReference ?? ""}
                      </>
                    )}
                  </b>
                  <p className="mt-1 text-[13px] text-[#505a71]">
                    {sh.items
                      .map(
                        (it) =>
                          `${it.quantity} × ${it.orderItem.product.name}`,
                      )
                      .join(", ")}
                  </p>
                  <small>{formatDateTime(sh.createdAt)}</small>
                </div>
              ))}
            </section>
          )}

          {(returns.length > 0 || canRequestReturn) && (
            <section className="card">
              <h2>
                <RotateCcw />
                Returns &amp; refunds
              </h2>
              {returns.map((ret) => (
                <div
                  key={ret.id}
                  className="flex flex-col gap-3 border-b border-[#e5e7ee] pb-4 last:border-b-0 last:pb-0"
                >
                  <div className="between">
                    <div>
                      <b>{ret.reference}</b>
                      <small>
                        {ret.reason}, requested by{" "}
                        {ret.requestedBy?.name ?? "-"},{" "}
                        {formatDateTime(ret.createdAt)}
                      </small>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <b>{formatMoney(ret.refundCents, order.currency)}</b>
                      <div className="flex flex-wrap gap-1.5">
                        {ret.kind === "RETURN" && (
                          <ReturnStatusBadge status={ret.status} />
                        )}
                        {ret.status !== "REJECTED" &&
                          ret.status !== "REQUESTED" && (
                            <RefundStatusBadge status={ret.refundStatus} />
                          )}
                      </div>
                    </div>
                  </div>
                  <ul className="divide-y divide-[#e5e7ee] text-[13px]">
                    {ret.items.map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2"
                      >
                        <span>
                          {item.quantity} × {item.orderItem.product.name}
                        </span>
                        <small>
                          {ret.kind !== "RETURN"
                            ? "Not shipped"
                            : item.condition === "DAMAGED"
                              ? "Damaged"
                              : "Resellable"}{", "}
                          {formatMoney(
                            item.quantity * item.orderItem.unitPriceCents,
                            order.currency,
                          )}
                        </small>
                      </li>
                    ))}
                  </ul>
                  {ret.decidedAt && (
                    <small>
                      {ret.status === "REJECTED" ? "Rejected" : "Approved"} by{" "}
                      {ret.decidedBy?.name ?? "-"},{" "}
                      {formatDateTime(ret.decidedAt)}
                      {ret.decisionNote ? `: "${ret.decisionNote}"` : ""}
                    </small>
                  )}
                  {ret.refundedAt && (
                    <small>
                      Refund paid {formatDateTime(ret.refundedAt)}
                      {ret.refundNote ? `: ${ret.refundNote}` : ""}
                    </small>
                  )}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <ReturnActions
                      returnId={ret.id}
                      status={ret.status}
                      refundStatus={ret.refundStatus}
                      isOwner={isOwner}
                      valueNaira={ret.valueCents / 100}
                    />
                    <div className="flex items-center gap-2 text-xs text-[#697184]">
                      Assigned to
                      <AssigneeControl
                        kind="return"
                        id={ret.id}
                        currentAssigneeId={ret.assignedToId}
                        members={members}
                        isOwner={isOwner}
                        currentUserId={session!.user.id}
                      />
                    </div>
                  </div>
                </div>
              ))}
              {canRequestReturn && (
                <details className="disclosure">
                  <summary>Request a return</summary>
                  <RequestReturnForm
                    orderId={order.id}
                    lines={returnableLines}
                  />
                </details>
              )}
            </section>
          )}
        </div>

        <div className="orderStack">
          <section className="card">
            <h2>Details</h2>
            <div className="between">
              <b>Assigned to</b>
              <AssigneeControl
                kind="order"
                id={order.id}
                currentAssigneeId={order.assignedToId}
                members={members}
                isOwner={isOwner}
                currentUserId={session!.user.id}
              />
            </div>
            <div className="between">
              <b>Delivery details</b>
            </div>
            <small>{order.deliveryAddress || "No address added"}</small>
            {order.notes && (
              <p className="text-[13px] text-[#505a71]">{order.notes}</p>
            )}
            <details className="disclosure">
              <summary>Edit delivery details</summary>
              <OrderDetailsForm
                orderId={order.id}
                notes={order.notes}
                deliveryAddress={order.deliveryAddress}
                dueAt={order.dueAt}
                addressOptions={order.customer.addresses}
                editable={
                  order.status !== "FULFILLED" && order.status !== "CANCELLED"
                }
              />
            </details>
          </section>

          <section className="card">
            <h2>
              <Clock3 />
              Order activity
            </h2>
            {auditLog.length === 0 ? (
              <small>No history yet.</small>
            ) : (
              auditLog.map((entry) => (
                <div key={entry.id} className="orderEvent">
                  <span>
                    {auditLabel(entry.action)}
                    <small>
                      {entry.actor?.name ?? "System"},{" "}
                      {formatDateTime(entry.createdAt)}
                    </small>
                  </span>
                </div>
              ))
            )}
          </section>
        </div>
      </div>

      <section className="card paper printOnly" aria-hidden="true">
        <div className="between">
          <h2>{org?.name ?? "Dispatch"}</h2>
          <strong>INVOICE</strong>
        </div>
        <h1>Invoice</h1>
        <p>
          {order.reference}, {formatDateTime(order.createdAt)}
        </p>
        <h3>{customerLabel(order.customer)}</h3>
        {order.deliveryAddress && <p>{order.deliveryAddress}</p>}
        {order.items.map((item) => (
          <div className="between billRow" key={item.id}>
            <span>
              {withOption(item.product.name, item.variantLabel)}
              <small>
                {item.quantity} ×{" "}
                {formatMoney(item.unitPriceCents, order.currency)}
              </small>
            </span>
            {formatMoney(item.unitPriceCents * item.quantity, order.currency)}
          </div>
        ))}
        <div className="between">
          Order total<b>{formatMoney(order.totalCents, order.currency)}</b>
        </div>
        <div className="between">
          Received<b>{formatMoney(paidCents, order.currency)}</b>
        </div>
        <div className="between orderSum">
          Balance due
          <strong>{formatMoney(balanceCents, order.currency)}</strong>
        </div>
      </section>
    </div>
  );
}
