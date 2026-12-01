"use client";

import { Switch, useToast } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import {
  WEIGHT_NEEDS_SUBSECTIONS,
  WEIGHT_SUBSECTIONS_LABEL,
  WEIGHT_SUBSECTIONS_NOTE,
  weightSavedDetail,
  weightSavedTitle,
  weightSubsectionsState,
} from "@/lib/performance/subsections-wording";
import { useFeatureSettings } from "@/lib/store/features";

/**
 * Whether each subsection has its own weight, or the subsections in a section count equally.
 *
 * ## It is offered only where it exists, and only while subsections are in use
 *
 * `weightSubsections` is `null` when the server has not said: an API one deploy behind, or no
 * server. That is not a company's answer, so **nothing is drawn** (not a switch, and not a line
 * about it): the setting does not exist there. While the company's features are on their way
 * nothing is drawn either, so a row never appears late under somebody's pointer.
 *
 * It is greyed while Use subsections is off, with the reason beside it. The server turns it off by
 * itself when Use subsections goes off and keeps the weights that were typed (decision 12), so the
 * switch here only ever reads what the server holds.
 *
 * Modelled on `UseSubsectionsCard`: a name, one info icon, the reason beside anything greyed.
 */
export function WeightSubsectionsCard({
  connected,
  onChanged,
}: {
  connected: boolean;
  /** Called after the switch is saved, so the weights it decides are read again. */
  onChanged?: () => void;
}) {
  const features = useFeatureSettings();
  const toast = useToast();
  const on = features.weightSubsections ?? null;
  if (!connected || on === null) return null;

  const subsectionsOn = features.useSubsections !== false;
  const readOnly = !features.editable;

  async function set(next: boolean) {
    try {
      await features.setWeightSubsections(next);
      onChanged?.();
      toast.push({
        tone: "success",
        title: weightSavedTitle(next),
        detail: weightSavedDetail(next),
      });
    } catch (error) {
      toast.push({
        tone: "danger",
        title: "That was refused",
        ...(error instanceof Error ? { detail: error.message } : {}),
      });
    }
  }

  return (
    <div className="flex flex-col gap-3 px-5 py-4">
      <Switch
        /* The name is set here and not left to the label, because the label holds the
           tooltip's button and would add its name to the switch's. */
        aria-label={WEIGHT_SUBSECTIONS_LABEL}
        label={
          <span className="inline-flex items-center gap-1.5">
            {WEIGHT_SUBSECTIONS_LABEL}
            <InfoTooltip
              label="About weighting subsections"
              text={WEIGHT_SUBSECTIONS_NOTE}
            />
          </span>
        }
        /* While it is greyed the line says why; otherwise it says what the switch means right now. */
        description={
          subsectionsOn ? weightSubsectionsState(on) : WEIGHT_NEEDS_SUBSECTIONS
        }
        checked={on && subsectionsOn}
        disabled={
          readOnly || !subsectionsOn || features.saving === "weightSubsections"
        }
        onChange={(event) => void set(event.target.checked)}
      />
    </div>
  );
}
