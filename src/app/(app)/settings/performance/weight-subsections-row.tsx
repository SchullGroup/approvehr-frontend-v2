"use client";

import { SettingSwitchRow } from "@/components/settings/setting-rows";
import {
  WEIGHT_NEEDS_SUBSECTIONS,
  WEIGHT_SUBSECTIONS_LABEL,
  WEIGHT_SUBSECTIONS_NOTE,
  weightSubsectionsState,
} from "@/lib/performance/subsections-wording";
import { useFeatureSettings } from "@/lib/store/features";
import { keepSetting } from "./asking-switch-row";

/**
 * Whether each subsection has its own weight, or the subsections in a section
 * count equally.
 *
 * Greyed while Use subsections is off, with the reason under it. The server turns
 * it off by itself then and keeps the weights that were typed.
 *
 * `weightSubsections` is `null` when the server has not said: the setting does not
 * exist there, so nothing is drawn.
 */
export function WeightSubsectionsRow({
  onChanged,
}: {
  /** Called after the switch is saved, so the weights it decides are read again. */
  onChanged?: () => void;
}) {
  const features = useFeatureSettings();
  const on = features.weightSubsections ?? null;
  if (on === null) return null;
  const inUse = features.useSubsections !== false;

  return (
    <SettingSwitchRow
      label={WEIGHT_SUBSECTIONS_LABEL}
      help={WEIGHT_SUBSECTIONS_NOTE}
      description={
        inUse ? weightSubsectionsState(on) : WEIGHT_NEEDS_SUBSECTIONS
      }
      checked={on && inUse}
      busy={
        !features.editable || !inUse || features.saving === "weightSubsections"
      }
      save={async (next) => {
        await keepSetting(features.setWeightSubsections(next));
        onChanged?.();
      }}
    />
  );
}
