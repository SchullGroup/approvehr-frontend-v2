"use client";

import { useFeatureSettings } from "@/lib/store/features";
import { AskingSwitchRow } from "./asking-switch-row";

/** What it does, behind the icon beside the switch's name. */
const INFO =
  "People can attach up to five finished tasks to an answer in their own self-appraisal, each with a short note, and flag a wrong item on their list. Colleagues who shared a project are listed first when feedback is asked for. Task titles aren't saved, and it never changes a score. Turning it off stops anything new and keeps what's there. Before you switch it on, tell your staff and check with whoever handles data protection whether an assessment is needed.";

/**
 * Whether people may use their own finished project work in their review answers.
 *
 * All of it is evidence for a person to read. **None of it reaches a mark.** It
 * puts a person's name beside the work they chose to show, so it starts off and
 * turning it on asks first. Turning it off is one press: it stops anything new and
 * **keeps everything already written**.
 *
 * The work is on the project boards, so without Projects there is nothing to
 * offer and no switch, unless it is already on, when it can still be turned off.
 *
 * `workInAnswers` is `null` when the server has not said. That is not "off", so no
 * switch is drawn for it.
 */
export function WorkInAnswersRow() {
  const features = useFeatureSettings();
  const on = features.workInAnswers;
  if (on === null || (!features.flags.projects && !on)) return null;

  return (
    <AskingSwitchRow
      label="Let people add their finished work to their review answers"
      help={INFO}
      checked={on}
      busy={!features.editable || features.saving === "workInAnswers"}
      asksWhen
      title="Let people add their work to review answers?"
      confirmLabel="Switch it on"
      save={features.setWorkInAnswers}
    />
  );
}
