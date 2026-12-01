"use client";

import { useState } from "react";
import { ConfirmDialog, Switch, useToast } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import {
  TURN_OFF_SUBSECTIONS_BODY,
  TURN_OFF_SUBSECTIONS_CONFIRM,
  TURN_OFF_SUBSECTIONS_TITLE,
  USE_SUBSECTIONS_LABEL,
  USE_SUBSECTIONS_NOTE,
  subsectionsInUseState,
  subsectionsSavedDetail,
  subsectionsSavedTitle,
} from "@/lib/performance/subsections-wording";
import { useFeatureSettings } from "@/lib/store/features";
import {
  LOADING,
  LOAD_FAILED,
  NOT_ON_SERVER,
  NO_SERVER,
  READ_ONLY,
} from "./setting-copy";

/**
 * Whether sections can hold subsections.
 *
 * ## What the switch decides
 *
 * It is a real switch. On, a section can hold subsections, and every place that offers one does
 * (the editor under it, the picker a question is filed through, the rows a period asks). Off, a
 * section holds its questions directly: no competency is asked on a form or added to a new
 * period, none counts, and a section is scored from the questions under it. **Nothing is deleted
 * by turning it off**: the subsections, their ratings and the questions filed under them wait for
 * it to come back, and a period that has started keeps what it started with.
 *
 * Because off changes what people are asked, turning it off **asks first** and says so. Turning it
 * on does not: it adds nothing anybody has to answer until a period asks for it.
 *
 * ## Three states that are not "off"
 *
 * `useSubsections` is `null` when the server has not said: an API one deploy behind, or no server
 * at all. That is not a company's answer, so no switch is offered for it, and the screens read it
 * as on (`showsSubsections`). Showing "off" would be a claim about a setting that does not exist
 * there, and hiding what that server has would change what somebody sees for nothing.
 *
 * Modelled on `OverallMarkCard`: a name, one info icon, the reason beside anything greyed. It has
 * no paragraph under it.
 */
export function UseSubsectionsCard({
  connected,
  readOnlyNote = true,
  onChanged,
}: {
  /** False offline: there is no server holding a company's setting. */
  connected: boolean;
  /**
   * Whether the card says why it is read only. On the Sections tab the editor under it says
   * so for the whole page, so the card leaves it to that and the reason is not said twice.
   */
  readOnlyNote?: boolean;
  /** Called after the switch is saved, so what depends on it is read again. */
  onChanged?: () => void;
}) {
  const features = useFeatureSettings();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const on = features.useSubsections;
  const reading = features.loading && on === null;
  const failed = !features.loading && features.error != null;
  const switchable = connected && on !== null;

  async function set(next: boolean) {
    setAsking(false);
    try {
      await features.setUseSubsections(next);
      onChanged?.();
      toast.push({
        tone: "success",
        title: subsectionsSavedTitle(next),
        detail: subsectionsSavedDetail(next),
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
      {reading ? (
        <p className="text-body-sm text-muted">{LOADING}</p>
      ) : switchable ? (
        <>
          <Switch
            /* The name is set here and not left to the label, because the label
               holds the tooltip's button and would add its name to the switch's. */
            aria-label={USE_SUBSECTIONS_LABEL}
            label={
              <span className="inline-flex items-center gap-1.5">
                {USE_SUBSECTIONS_LABEL}
                <InfoTooltip
                  label="About subsections"
                  text={USE_SUBSECTIONS_NOTE}
                />
              </span>
            }
            description={subsectionsInUseState(on)}
            checked={on}
            disabled={
              !features.editable || features.saving === "useSubsections"
            }
            onChange={(event) => {
              /* Off asks first, on goes straight through. */
              if (event.target.checked) void set(true);
              else setAsking(true);
            }}
          />
          <ConfirmDialog
            open={asking}
            onClose={() => setAsking(false)}
            onConfirm={() => void set(false)}
            title={TURN_OFF_SUBSECTIONS_TITLE}
            body={TURN_OFF_SUBSECTIONS_BODY}
            confirmLabel={TURN_OFF_SUBSECTIONS_CONFIRM}
            tone="primary"
            loading={features.saving === "useSubsections"}
          />
          {readOnlyNote && !features.editable && (
            <p className="text-body-sm text-muted">{READ_ONLY}</p>
          )}
        </>
      ) : failed ? (
        <p className="text-body-sm text-muted">{LOAD_FAILED}</p>
      ) : (
        <p className="text-body-sm text-muted">
          {connected ? NOT_ON_SERVER : NO_SERVER}
        </p>
      )}
    </div>
  );
}
