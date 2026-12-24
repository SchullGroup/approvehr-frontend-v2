"use client";

import {
  FOLLOW_LABEL,
  FOLLOW_NOTE,
  FOLLOW_ON_BODY,
  FOLLOW_ON_CONFIRM,
  FOLLOW_ON_TITLE,
} from "@/lib/performance/department-weights";
import { useFeatureSettings } from "@/lib/store/features";
import { AskingSwitchRow } from "./asking-switch-row";

/**
 * Whether a sub-department with no weights of its own is scored on the weights of
 * the department above it.
 *
 * Off (every company until it chooses), it follows the company. On, it follows the
 * nearest department above it that has some. It is **fixed for each period when the
 * period starts**. Turning it on changes whose weights some people are scored on,
 * so it asks first; turning it off is one press.
 *
 * `sentence` is the rule in force in the server's words, drawn as it came. `null`
 * for the setting is a server that has not said, which is not "off".
 */
export function FollowParentRow({
  sentence,
  onChanged,
}: {
  sentence: string | null;
  /** Called after a save, so the sentence is read again. */
  onChanged: () => void;
}) {
  const features = useFeatureSettings();
  const on = features.subDepartmentsFollowParent;
  if (on === null) return null;

  return (
    <AskingSwitchRow
      label={FOLLOW_LABEL}
      help={FOLLOW_NOTE}
      description={sentence ?? undefined}
      checked={on}
      busy={
        !features.editable || features.saving === "subDepartmentsFollowParent"
      }
      asksWhen
      title={FOLLOW_ON_TITLE}
      body={FOLLOW_ON_BODY}
      confirmLabel={FOLLOW_ON_CONFIRM}
      save={async (next) => {
        await features.setSubDepartmentsFollowParent(next);
        onChanged();
      }}
    />
  );
}
