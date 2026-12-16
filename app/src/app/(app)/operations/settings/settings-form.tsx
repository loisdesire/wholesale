"use client";

import { useSubmitAction } from "@/lib/use-submit-action";
import { updateSlaSettingsAction, type FormState } from "./actions";
import { SLA_FIELDS, type SlaKey, type SlaOverrides, type SlaThresholds } from "@/lib/ops-config";

export function SlaSettingsForm({
  overrides,
  defaults,
}: {
  overrides: SlaOverrides;
  defaults: SlaThresholds;
}) {
  const { state, pending, formProps } = useSubmitAction(updateSlaSettingsAction, { error: null } as FormState, {
    resetOnSuccess: false,
  });

  const groups = [...new Set(SLA_FIELDS.map((f) => f.group))];

  return (
    <form {...formProps}>
      <p>
        Hours before work needs attention. Leave a field blank to use its default. These numbers control when the
        needs-attention queue and overdue metrics flag a warning or critical exception; they take effect immediately.
      </p>

      {groups.map((group) => (
        <div key={group} className="thresholdGroup">
          <div className="thresholdGroupTitle">{group}</div>
          <div className="threshold" style={{ paddingBottom: 4 }}>
            <b>Activity</b>
            <b>Hours</b>
            <b>Default</b>
          </div>
          {SLA_FIELDS.filter((f) => f.group === group).map((f) => (
            <label key={f.key} className="threshold single">
              <span>{f.label}</span>
              <input
                type="number"
                name={f.key}
                min={1}
                placeholder={String(defaults[f.key])}
                defaultValue={overrides[f.key as SlaKey] ?? ""}
              />
              <small>{defaults[f.key]}h</small>
            </label>
          ))}
        </div>
      ))}

      <div className="tools">
        <button type="submit" disabled={pending} className="btn primary">
          {pending ? "Saving..." : "Save thresholds"}
        </button>
        {state.error && <span role="alert">{state.error}</span>}
        {state.saved && !state.error && <span className="prefSaved">Saved.</span>}
      </div>
    </form>
  );
}
