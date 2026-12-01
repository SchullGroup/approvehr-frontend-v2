"use client";

import { useState } from "react";
import { ConfirmDialog, Switch, useToast } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import {
  MOVER_LABEL,
  MOVER_NOTE,
  MOVER_OFF_BODY,
  MOVER_OFF_CONFIRM,
  MOVER_OFF_TITLE,
  MOVER_SAVED_DETAIL,
  moverSavedTitle,
} from "@/lib/performance/department-weights";
import { useFeatureSettings } from "@/lib/store/features";
import { actionMessage } from "@/lib/use-action";
import { READ_ONLY } from "./setting-copy";

/**
 * Which department's weights a person who changes department during a period is scored on.
 *
 * ## What the switch decides
 *
 * On (the owner's decision, for every company), a person is scored with the weights of the department
 * they were in **when the period started**. Off, with the weights of the department they are in now.
 * It decides nothing for a company whose departments all follow its weights, and it is **fixed for each
 * period when the period starts**, so turning it over moves no score in one that has started.
 *
 * ## The sentence under it is the server's
 *
 * `sentence` is the rule in force, in the server's words, and is drawn as it came. Nothing here says
 * which rule is on: that is `mover.sentence`, read with the departments and read again after a save
 * (`onChanged`).
 *
 * ## Three states that are not "off"
 *
 * `keepStartingDepartmentWeights` is `null` when the server has not said: an API one deploy behind, or
 * no server. That is not a company's answer, so **no switch is offered for it**, and showing "off"
 * would be a claim about a setting that does not exist there. While the company's settings are on their
 * way nothing is drawn either, so a row never appears late under somebody's pointer. The sentence, which
 * comes with the departments, is still drawn where it is known.
 *
 * ## Off asks first, on does not
 *
 * Turning it off changes whose weights somebody is scored on, so it asks, and says what it does and
 * that a started period keeps its rule. Turning it back on is one press: it is the default.
 *
 * Modelled on `WorkInAnswersCard`, which asks first the other way round.
 */
export function KeepStartingDepartmentCard({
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
  const on = features.keepStartingDepartmentWeights;
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const saving = features.saving === "keepStartingDepartmentWeights";
  const switchable = connected && on !== null;

  async function save(next: boolean) {
    setProblem(null);
    try {
      await features.setKeepStartingDepartmentWeights(next);
      setAsking(false);
      onChanged();
      toast.push({
        tone: "success",
        title: moverSavedTitle(next),
        detail: MOVER_SAVED_DETAIL,
      });
    } catch (error) {
      setProblem(actionMessage(error, "that setting"));
      setAsking(false);
    }
  }

  /* While the settings are on their way, and where the server has no such setting, no control. */
  if (!switchable && sentence === null) return null;

  return (
    <>
      <div className="flex flex-col gap-2 px-5 py-4">
        {switchable && (
          <Switch
            /* The name is set here and not left to the label, because the label holds the tooltip's
               button and would add its name to the switch's. */
            aria-label={MOVER_LABEL}
            label={
              <span className="inline-flex items-center gap-1.5">
                {MOVER_LABEL}
                <InfoTooltip
                  label="About changing department"
                  text={MOVER_NOTE}
                />
              </span>
            }
            checked={on}
            disabled={!features.editable || saving}
            onChange={(event) => {
              /* Off asks first. On is the default and one press. */
              if (event.target.checked) void save(true);
              else setAsking(true);
            }}
          />
        )}
        {sentence !== null && (
          <p className="text-body-sm text-muted">{sentence}</p>
        )}
        {switchable && !features.editable && (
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
        title={MOVER_OFF_TITLE}
        tone="primary"
        confirmLabel={MOVER_OFF_CONFIRM}
        loading={saving}
        onConfirm={() => void save(false)}
        body={MOVER_OFF_BODY}
      />
    </>
  );
}
