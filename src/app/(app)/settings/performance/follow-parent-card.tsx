"use client";

import { useState } from "react";
import { ConfirmDialog, Switch, useToast } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import {
  FOLLOW_LABEL,
  FOLLOW_NOTE,
  FOLLOW_ON_BODY,
  FOLLOW_ON_CONFIRM,
  FOLLOW_ON_TITLE,
  FOLLOW_SAVED_DETAIL,
  followSavedTitle,
} from "@/lib/performance/department-weights";
import { useFeatureSettings } from "@/lib/store/features";
import { actionMessage } from "@/lib/use-action";
import { READ_ONLY } from "./setting-copy";

/**
 * Whether a sub-department with no weights of its own is scored on the weights of the department
 * above it.
 *
 * ## What the switch decides
 *
 * Off (every company until it chooses), a sub-department with no set of its own follows the company,
 * whether or not the department it belongs to has weights. On, it follows the nearest department above
 * it that has some, and the company's if none does. A sub-department with weights of its own keeps
 * them either way, and it is **fixed for each period when the period starts**, so turning it over
 * moves no score in one that has started. It decides nothing for a company with no department weights.
 *
 * ## The sentence under it is the server's
 *
 * `sentence` is the rule in force, in the server's words, drawn as it came and read again after a save
 * (`onChanged`). Nothing here says which rule is on.
 *
 * ## Three states that are not "off"
 *
 * `subDepartmentsFollowParent` is `null` when the server has not said: an API one deploy behind, or no
 * server. That is not a company's answer, so **no switch is offered for it**, and showing "off" would be
 * a claim about a setting that does not exist there. While the company's settings are on their way
 * nothing is drawn either, so a row never appears late under somebody's pointer.
 *
 * ## On asks first, off does not
 *
 * Turning it on changes whose weights some people are scored on from the next period, and the two can
 * differ, so it asks and says so. Turning it off goes back to what every company had: one press.
 *
 * Modelled on `KeepStartingDepartmentCard`, which asks first the other way round.
 */
export function FollowParentCard({
  connected,
  sentence,
  onChanged,
}: {
  /** False offline: there is no server holding a company's setting. */
  connected: boolean;
  /** The server's sentence for the rule in force, or `null` when it sent none. */
  sentence: string | null;
  /** Called after a save, so the sentence is read again. */
  onChanged: () => void;
}) {
  const features = useFeatureSettings();
  const toast = useToast();
  const on = features.subDepartmentsFollowParent;
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const saving = features.saving === "subDepartmentsFollowParent";
  const switchable = connected && on !== null;

  async function save(next: boolean) {
    setProblem(null);
    try {
      await features.setSubDepartmentsFollowParent(next);
      setAsking(false);
      onChanged();
      toast.push({
        tone: "success",
        title: followSavedTitle(next),
        detail: FOLLOW_SAVED_DETAIL,
      });
    } catch (error) {
      setProblem(actionMessage(error, "that setting"));
      setAsking(false);
    }
  }

  /* While the settings are on their way, and where the server has no such setting, no control. */
  if (!switchable) return null;

  return (
    <>
      <div className="flex flex-col gap-2 px-5 py-4">
        <Switch
          /* The name is set here and not left to the label, because the label holds the tooltip's
             button and would add its name to the switch's. */
          aria-label={FOLLOW_LABEL}
          label={
            <span className="inline-flex items-center gap-1.5">
              {FOLLOW_LABEL}
              <InfoTooltip
                label="About sub-departments following the department above"
                text={FOLLOW_NOTE}
              />
            </span>
          }
          checked={on}
          disabled={!features.editable || saving}
          onChange={(event) => {
            /* On asks first. Off is what every company had, and one press. */
            if (event.target.checked) setAsking(true);
            else void save(false);
          }}
        />
        {sentence !== null && (
          <p className="text-body-sm text-muted">{sentence}</p>
        )}
        {!features.editable && (
          <p className="text-body-sm text-muted">{READ_ONLY}</p>
        )}
        {problem && (
          <p role="alert" className="text-body-sm text-danger-text">
            {problem}
          </p>
        )}
      </div>

      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={FOLLOW_ON_TITLE}
        tone="primary"
        confirmLabel={FOLLOW_ON_CONFIRM}
        loading={saving}
        onConfirm={() => void save(true)}
        body={FOLLOW_ON_BODY}
      />
    </>
  );
}
