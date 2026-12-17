"use client";

import { useState } from "react";
import {
  Card,
  ConfirmDialog,
  Field,
  LoadState,
  Select,
  Switch,
  useToast,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import type {
  ApiAppraiserRuleOptions,
  AppraiserRulePrecedence,
} from "@/lib/api/appraiser-rule-options";
import {
  APPRAISERS_INTRO,
  MANAGE_ONLY,
  PRECEDENCE_CONFIRM,
  PRECEDENCE_LABEL,
  PRECEDENCE_NOTE,
  PRECEDENCE_OPTIONS,
  REACH_LABEL,
  REACH_NOTE,
  REACH_ON_BODY,
  REACH_ON_CONFIRM,
  REACH_ON_TITLE,
  precedenceAsks,
  precedenceConfirmBody,
  precedenceConfirmTitle,
  precedenceSavedTitle,
  reachSavedTitle,
} from "@/lib/performance/appraiser-rule-options";
import { useAppraiserRuleOptions } from "@/lib/store/appraiser-rule-options";
import { actionMessage } from "@/lib/use-action";
import { NEXT_PERIOD, NOT_ON_SERVER, NO_SERVER } from "./setting-copy";

/**
 * The Appraisers tab: the two choices about how an appraiser rule reaches people.
 *
 * ## What it decides
 *
 * - **Whether a department's rule also covers the departments below it.** Off (every company until it
 *   chooses): the people whose own department it is. On: the sub-departments too, and the nearest
 *   department with a rule decides.
 * - **Which rule wins when a team rule and a job role rule name different appraisers for somebody.** Use
 *   neither (every company until it chooses), or let one level win. Two rules at one level that disagree
 *   stay a conflict whatever is chosen.
 *
 * A period reads both when it starts, so a change moves nobody in one that is running.
 *
 * ## The sentences are the server's
 *
 * What each setting does today, and how many people it changes, is the server's sentence and count, drawn
 * as they came under the control they belong to and read again after a save. Nothing here works out who a
 * rule reaches or who would win. The words written here (`lib/performance/appraiser-rule-options.ts`) are
 * the names of the controls and what pressing one will do.
 *
 * ## The same asking as the other settings that change who is judged by whom
 *
 * Turning reach **on** asks first and turning it off is one press, as the sub-department switch beside it
 * on Departments does; letting a level win asks first and going back to "use neither" does not.
 *
 * ## Four states that are not "both at their defaults"
 *
 * Loading, failed, a server that predates the settings and no server each have their own line, and none
 * draws a control: a switch over a value nobody sent would look saved and decide nothing.
 *
 * A refusal is the server's own sentence under the control that asked, because the guard says who may not
 * change a setting and why (it will not let somebody change who appraises themselves).
 */
export function AppraisersPanel({ connected }: { connected: boolean }) {
  const options = useAppraiserRuleOptions();
  const { view } = options;

  if (!connected || !options.connected) {
    return (
      <Card>
        <p className="px-5 py-4 text-body-sm text-muted">{NO_SERVER}</p>
      </Card>
    );
  }
  /* The server refuses these to anybody who may not change settings, so nothing was asked and nothing is drawn. */
  if (!options.editable) {
    return (
      <Card>
        <p className="px-5 py-4 text-body-sm text-muted">{MANAGE_ONLY}</p>
      </Card>
    );
  }
  if (options.predates) {
    return (
      <Card>
        <p className="px-5 py-4 text-body-sm text-muted">{NOT_ON_SERVER}</p>
      </Card>
    );
  }

  return (
    <LoadState
      loading={options.loading}
      error={options.error}
      hasData={view !== null}
      subject="the appraiser rule settings"
      onRetry={options.reload}
      skeleton="list"
    >
      {view && <Choices view={view} save={options.save} />}
    </LoadState>
  );
}

type Which = "reach" | "precedence";

function Choices({
  view,
  save,
}: {
  view: ApiAppraiserRuleOptions;
  save: ReturnType<typeof useAppraiserRuleOptions>["save"];
}) {
  const toast = useToast();
  /* Whether each question is open, and, for the second, what it last asked about. They are two pieces of
     state because the dialog stays on screen for a moment as it closes and is drawn from what it has then:
     one read from "what is being asked" would flip to a default sentence over a dialog that is going away. */
  const [askingReach, setAskingReach] = useState(false);
  const [askingPrecedence, setAskingPrecedence] = useState(false);
  const [asked, setAsked] = useState<AppraiserRulePrecedence>("TEAM");
  const [saving, setSaving] = useState<Which | null>(null);
  /* A refusal sits under the control that asked, in the server's own words. */
  const [problem, setProblem] = useState<{ which: Which; text: string } | null>(
    null,
  );

  const reachOn = view.departmentRulesReachSubDepartments;

  async function saveReach(next: boolean) {
    setProblem(null);
    setSaving("reach");
    try {
      await save({ departmentRulesReachSubDepartments: next });
      toast.push({
        tone: "success",
        title: reachSavedTitle(next),
        detail: NEXT_PERIOD,
      });
    } catch (error) {
      setProblem({
        which: "reach",
        text: actionMessage(error, "that setting"),
      });
    } finally {
      setSaving(null);
      setAskingReach(false);
    }
  }

  async function savePrecedence(next: AppraiserRulePrecedence) {
    setProblem(null);
    setSaving("precedence");
    try {
      await save({ appraiserRulePrecedence: next });
      toast.push({
        tone: "success",
        title: precedenceSavedTitle(next),
        detail: NEXT_PERIOD,
      });
    } catch (error) {
      setProblem({
        which: "precedence",
        text: actionMessage(error, "that setting"),
      });
    } finally {
      setSaving(null);
      setAskingPrecedence(false);
    }
  }

  return (
    <>
      <Card className="divide-y divide-line">
        <p className="px-5 py-4 text-body-sm text-muted">{APPRAISERS_INTRO}</p>

        <div className="flex flex-col gap-2 px-5 py-4">
          <Switch
            /* The name is set here and not left to the label, because the label holds the tooltip's
               button and would add its name to the switch's. */
            aria-label={REACH_LABEL}
            label={
              <span className="inline-flex items-center gap-1.5">
                {REACH_LABEL}
                <InfoTooltip
                  label="About department rules reaching sub-departments"
                  text={REACH_NOTE}
                />
              </span>
            }
            checked={reachOn}
            disabled={saving !== null}
            onChange={(event) => {
              /* On asks first. Off is what every company had, and one press. */
              if (event.target.checked) setAskingReach(true);
              else void saveReach(false);
            }}
          />
          {view.reach.sentence !== null && (
            <p className="text-body-sm text-muted">{view.reach.sentence}</p>
          )}
          {problem?.which === "reach" && (
            <p role="alert" className="text-body-sm text-danger-text">
              {problem.text}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 px-5 py-4">
          <Field label={PRECEDENCE_LABEL} help={PRECEDENCE_NOTE}>
            <Select
              value={view.appraiserRulePrecedence}
              disabled={saving !== null}
              onChange={(event) => {
                const next = event.target.value as AppraiserRulePrecedence;
                if (next === view.appraiserRulePrecedence) return;
                /* A level winning asks first. "Use neither" is what every company had. */
                if (precedenceAsks(next)) {
                  setAsked(next);
                  setAskingPrecedence(true);
                } else void savePrecedence(next);
              }}
            >
              {PRECEDENCE_OPTIONS.map((one) => (
                <option key={one.value} value={one.value}>
                  {one.label}
                </option>
              ))}
            </Select>
          </Field>
          {view.precedence.sentence !== null && (
            <p className="text-body-sm text-muted">
              {view.precedence.sentence}
            </p>
          )}
          {problem?.which === "precedence" && (
            <p role="alert" className="text-body-sm text-danger-text">
              {problem.text}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1 px-5 py-4">
          {view.when !== null && (
            <p className="text-body-sm text-muted">{view.when}</p>
          )}
        </div>
      </Card>

      <ConfirmDialog
        open={askingReach}
        onClose={() => setAskingReach(false)}
        title={REACH_ON_TITLE}
        tone="primary"
        confirmLabel={REACH_ON_CONFIRM}
        loading={saving === "reach"}
        onConfirm={() => void saveReach(true)}
        body={REACH_ON_BODY}
      />
      <ConfirmDialog
        open={askingPrecedence}
        onClose={() => setAskingPrecedence(false)}
        title={precedenceConfirmTitle(asked)}
        tone="primary"
        confirmLabel={PRECEDENCE_CONFIRM}
        loading={saving === "precedence"}
        onConfirm={() => void savePrecedence(asked)}
        body={precedenceConfirmBody(asked)}
      />
    </>
  );
}
