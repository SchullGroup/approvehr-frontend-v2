"use client";

import { useFeatureSettings } from "@/lib/store/features";
import { AskingSwitchRow } from "./asking-switch-row";

/** What it does, and what it does not govern, behind the icon beside the switch's name. */
const INFO =
  "A manager confirming a done-or-not target sees the tasks linked to it. Only people who may confirm see that list, not the person whose objective it is. Nothing is filed, graded or scored. Closing a task as won't do, and accepting one, aren't affected by this switch.";

/**
 * Whether the two assists are offered: the linked tasks beside Confirm on a
 * done-or-not measure, and the week's finished tasks offered as text when somebody
 * writes a weekly line.
 *
 * It decides those two and nothing else, and neither files, submits, grades or
 * scores anything. It starts off, and turning it on asks first. Turning it off is
 * one press and deletes nothing, because the assists store nothing.
 *
 * Without Projects there are no tasks and so no switch, unless it is already on.
 * `workAssists` is `null` when the server has not said, which is not "off".
 */
export function WorkAssistsRow() {
  const features = useFeatureSettings();
  const on = features.workAssists;
  if (on === null || (!features.flags.projects && !on)) return null;

  return (
    <AskingSwitchRow
      label="Show linked tasks next to Confirm"
      help={INFO}
      checked={on}
      busy={!features.editable || features.saving === "workAssists"}
      asksWhen
      title="Switch on task suggestions?"
      confirmLabel="Switch it on"
      save={features.setWorkAssists}
    />
  );
}
