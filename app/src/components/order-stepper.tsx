import { Check } from "lucide-react";

const STEPS = ["DRAFT", "CONFIRMED", "PAID", "FULFILLED"] as const;
const STEP_LABEL: Record<(typeof STEPS)[number], string> = {
  DRAFT: "Draft",
  CONFIRMED: "Confirmed",
  PAID: "Paid",
  FULFILLED: "Shipped",
};

export function OrderStepper({ status }: { status: string }) {
  if (status === "CANCELLED") {
    return null;
  }

  const partly = status === "PARTIALLY_FULFILLED";
  const stage =
    status === "DRAFT"
      ? 0
      : status === "CONFIRMED"
        ? 1
        : status === "PAID"
          ? 2
          : 3;

  return (
    <section className="orderSteps" aria-label="Order progress">
      {STEPS.map((step, i) => {
        const reached = i <= stage;
        const label =
          partly && step === "FULFILLED" ? "Partly shipped" : STEP_LABEL[step];
        return (
          <div
            key={step}
            className={reached ? "reached" : undefined}
            aria-current={i === stage ? "step" : undefined}
          >
            <i aria-hidden="true" />
            <span>
              {reached && i === stage && <Check size={13} aria-hidden="true" />}
              {label}
            </span>
          </div>
        );
      })}
    </section>
  );
}
