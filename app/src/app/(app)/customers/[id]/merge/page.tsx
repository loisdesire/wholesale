import Link from "next/link";
import { contactLabel, customerLabel } from "@/lib/contact-label";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowLeftRight } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { auth } from "@/lib/auth";
import { previewMerge } from "@/lib/customer-merge";
import { findPossibleDuplicates } from "@/lib/customers";
import { tenantDb } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { CompareWithSelect, MergeForm } from "./merge-form";
import "../../customers.css";
import { BackLink } from "@/components/back-link";

export const metadata = { title: "Merge customers" };

export default async function MergePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ with?: string; keep?: string }>;
}) {
  const { id } = await params;
  const { with: otherId, keep } = await searchParams;
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const db = tenantDb(organizationId);

  const back = (
    <BackLink href={`/customers/${id}`} className="orderBack">
      <ArrowLeft size={16} />
      Back to customer
    </BackLink>
  );

  if (session!.user.role !== "OWNER") {
    return (
      <div className="crm">
        {back}
        <section className="card padded mergePanel">
          <p>
            Only an owner can merge customers.
          </p>
        </section>
      </div>
    );
  }

  const [thisCustomer, otherCustomers, duplicates] = await Promise.all([
    db.customer.findFirst({ where: { id, organizationId } }),
    db.customer.findMany({
      where: { organizationId, id: { not: id }, mergedIntoId: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true, phone: true },
    }),
    findPossibleDuplicates(organizationId, id).catch(() => []),
  ]);
  if (!thisCustomer) notFound();

  const resolvedOtherId =
    otherId ?? duplicates[0]?.customer.id ?? otherCustomers[0]?.id;

  if (!resolvedOtherId) {
    return (
      <div className="crm">
        {back}
        <section className="card padded mergePanel">
          <h2>Review duplicate</h2>
          <p>No eligible profiles to merge with.</p>
          <div className="tools">
            <Link href={`/customers/${id}`} className="btn">
              Back to customer
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const otherCustomer = await db.customer.findFirst({
    where: { id: resolvedOtherId, organizationId },
  });
  if (!otherCustomer) notFound();

  const keepOther = keep === otherCustomer.id;
  const target = keepOther ? otherCustomer : thisCustomer;
  const source = keepOther ? thisCustomer : otherCustomer;
  const label = customerLabel;

  let plan: Awaited<ReturnType<typeof previewMerge>> | null = null;
  let error: string | null = null;
  try {
    plan = await previewMerge(organizationId, source.id, target.id, {
      id: session!.user.id,
      role: session!.user.role,
    });
  } catch (err) {
    error = err instanceof Error ? err.message : "Could not preview this merge.";
  }

  const swapHref = `/customers/${id}/merge?with=${otherCustomer.id}&keep=${
    keepOther ? thisCustomer.id : otherCustomer.id
  }`;

  const compareOptions = otherCustomers.some((c) => c.id === otherCustomer.id)
    ? otherCustomers
    : [
        {
          id: otherCustomer.id,
          name: otherCustomer.name,
          phone: otherCustomer.phone,
        },
        ...otherCustomers,
      ];

  return (
    <div className="crm">
      {back}
      <div className="between heading" style={{ marginBottom: 22 }}>
        <div>
          <h1>Merge customers</h1>
          <p>Nothing is deleted. A merge can be undone.</p>
        </div>
      </div>

      <section className="card padded mergePanel">
        <h2>Review duplicate</h2>

        <CompareWithSelect
          customerId={id}
          selectedId={otherCustomer.id}
          options={compareOptions.map((c) => ({
            id: c.id,
            label: c.name ? `${c.name}, ${contactLabel(c.phone)}` : contactLabel(c.phone),
          }))}
        />

        {error ? (
          <p role="alert" className="owed">
            {error}
          </p>
        ) : (
          plan && (
            <>
              <div className="between">
                <div>
                  <small>Keep</small>
                  <span className="crmPerson">
                    <Avatar name={label(target)} />
                    <span>
                      <b>{label(target)}</b>
                      <small>{contactLabel(target.phone)}</small>
                    </span>
                  </span>
                </div>
                <Link
                  href={swapHref}
                  className="btn"
                  aria-label="Swap profiles"
                  title="Swap profiles"
                >
                  <ArrowLeftRight />
                </Link>
                <div>
                  <small>Archive</small>
                  <span className="crmPerson">
                    <Avatar name={label(source)} />
                    <span>
                      <b>{label(source)}</b>
                      <small>{contactLabel(source.phone)}</small>
                    </span>
                  </span>
                </div>
              </div>

              <p>
                {plan.orders.length} orders, {plan.returnIds.length} returns,{" "}
                {plan.conversationIds.length} conversations and{" "}
                {plan.addressesToMove.length} addresses will move to{" "}
                {label(target)}. You can undo this later.
              </p>

              {plan.priceConflicts.length > 0 && (
                <div className="privateNote" style={{ margin: 0 }}>
                  <b>Agreed price conflicts</b>
                  <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                    {plan.priceConflicts.map((c) => (
                      <li key={c.productId}>
                        {c.sku}: {label(target)}&apos;s{" "}
                        {formatMoney(c.targetPriceCents)} is kept;{" "}
                        {formatMoney(c.sourcePriceCents)} stays on the archived
                        record.
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {plan.warnings.length > 0 && (
                <div className="privateNote" style={{ margin: 0 }}>
                  <b>Check before merging</b>
                  <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                    {plan.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <MergeForm
                cancelHref={`/customers/${id}`}
                sourceId={source.id}
                targetId={target.id}
                sourceLabel={label(source)}
                targetLabel={label(target)}
              />
            </>
          )
        )}
      </section>
    </div>
  );
}
