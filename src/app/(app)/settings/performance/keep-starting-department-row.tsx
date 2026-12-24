"use client";

import {
  MOVER_LABEL,
  MOVER_NOTE,
  MOVER_OFF_BODY,
  MOVER_OFF_CONFIRM,
  MOVER_OFF_TITLE,
} from "@/lib/performance/department-weights";
import { useFeatureSettings } from "@/lib/store/features";
import { SettingRow } from "@/components/settings/setting-rows";
import { AskingSwitchRow } from "./asking-switch-row";

/**
 * Which department's weights a person who changes department during a period is
 * scored on.
 *
 * On (the owner's decision, for every company), the department they were in when
 * the period started. Off, the one they are in now. It is **fixed for each period
 * when the period starts**. Turning it off changes whose weights somebody is scored
 * on, so it asks first; turning it back on is one press.
 *
 * `sentence` is the rule in force in the server's words, drawn as it came. Where the
 * server sends the sentence and not the setting, the sentence is still said.
 */
export function KeepStartingDepartmentRow({
  sentence,
  onChanged,
}: {
  sentence: string | null;
  /** Called after a save, so the sentence is read again. */
  onChanged: () => void;
}) {
  const features = useFeatureSettings();
  const on = features.keepStartingDepartmentWeights;
  if (on === null)
    return sentence === null ? null : (
      <SettingRow label="People who change department" note={sentence} />
    );

  return (
    <AskingSwitchRow
      label={MOVER_LABEL}
      help={MOVER_NOTE}
      description={sentence ?? undefined}
      checked={on}
      busy={
        !features.editable ||
        features.saving === "keepStartingDepartmentWeights"
      }
      asksWhen={false}
      title={MOVER_OFF_TITLE}
      body={MOVER_OFF_BODY}
      confirmLabel={MOVER_OFF_CONFIRM}
      save={async (next) => {
        await features.setKeepStartingDepartmentWeights(next);
        onChanged();
      }}
    />
  );
}
