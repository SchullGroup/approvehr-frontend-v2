"use client";

import {
  TURN_OFF_SUBSECTIONS_BODY,
  TURN_OFF_SUBSECTIONS_CONFIRM,
  TURN_OFF_SUBSECTIONS_TITLE,
  USE_SUBSECTIONS_LABEL,
  USE_SUBSECTIONS_NOTE,
  subsectionsInUseState,
} from "@/lib/performance/subsections-wording";
import { useFeatureSettings } from "@/lib/store/features";
import { AskingSwitchRow } from "./asking-switch-row";

/**
 * Whether sections can hold subsections.
 *
 * Off, a section holds its questions directly: no competency is asked on a form or
 * added to a new period, none counts, and a section is scored from the questions
 * under it. **Nothing is deleted**, and a period that has started keeps what it
 * started with. Because off changes what people are asked, it asks first; on does
 * not.
 *
 * `useSubsections` is `null` when the server has not said. That is not "off", so no
 * switch is drawn and the screens read it as on (`showsSubsections`).
 */
export function UseSubsectionsRow({ onChanged }: { onChanged?: () => void }) {
  const features = useFeatureSettings();
  const on = features.useSubsections;
  if (on === null) return null;

  return (
    <AskingSwitchRow
      label={USE_SUBSECTIONS_LABEL}
      help={USE_SUBSECTIONS_NOTE}
      description={subsectionsInUseState(on)}
      checked={on}
      busy={!features.editable || features.saving === "useSubsections"}
      asksWhen={false}
      title={TURN_OFF_SUBSECTIONS_TITLE}
      body={TURN_OFF_SUBSECTIONS_BODY}
      confirmLabel={TURN_OFF_SUBSECTIONS_CONFIRM}
      save={async (next) => {
        await features.setUseSubsections(next);
        onChanged?.();
      }}
    />
  );
}
