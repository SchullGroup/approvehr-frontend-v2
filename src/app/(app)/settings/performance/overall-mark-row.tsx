"use client";

import { SettingSwitchRow } from "@/components/settings/setting-rows";
import type { ManagerAppraisalPart } from "@/lib/performance/overall-mark-wording";
import { useFeatureSettings } from "@/lib/store/features";
import { keepSetting } from "./asking-switch-row";

/**
 * Whether an appraisal form ends with an overall rating.
 *
 * It decides what a form **offers**, and is read once, when a form opens. A form
 * already open keeps what it was, and a rating already given is never hidden or
 * changed.
 *
 * A manager's form asks for the rating **whatever this says** in a period that
 * weights Manager appraisal, so where the server has that part the exception is
 * named. Where the weights are not in yet nothing is known, and nothing is said
 * (`ManagerAppraisalPart`).
 *
 * `overallMark` is `null` when the server has not said. That is not "off", so no
 * switch is drawn for it.
 */
export function OverallMarkRow({
  onChanged,
  managerAppraisal = { state: "none" },
}: {
  /** Called after a save, so the parts are read again. */
  onChanged: () => void;
  managerAppraisal?: ManagerAppraisalPart;
}) {
  const features = useFeatureSettings();
  const on = features.overallMark;
  if (on === null) return null;
  const always =
    managerAppraisal.state === "has"
      ? ` Managers must give one in a period that weights ${managerAppraisal.label}.`
      : "";

  return (
    <SettingSwitchRow
      label="Ask for an overall rating at the end of each appraisal"
      help={`People pick one of the rating names. It applies to forms opened from now on, and a rating already given never changes.${always}`}
      checked={on}
      busy={!features.editable || features.saving === "overallMark"}
      save={async (next) => {
        await keepSetting(features.setOverallMark(next));
        onChanged();
      }}
    />
  );
}
