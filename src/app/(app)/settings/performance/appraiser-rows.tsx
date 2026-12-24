"use client";

import { useState } from "react";
import { FieldSet, Radio } from "@/components/ui";
import { SettingRow, SettingRows } from "@/components/settings/setting-rows";
import { useOpened } from "@/components/payroll/use-opened";
import type {
  ApiAppraiserRuleOptions,
  AppraiserRulePrecedence,
} from "@/lib/api/appraiser-rule-options";
import {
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
  precedenceLabel,
} from "@/lib/performance/appraiser-rule-options";
import type { useAppraiserRuleOptions } from "@/lib/store/appraiser-rule-options";
import { AskingSwitchRow } from "./asking-switch-row";
import { SettingDialog } from "./setting-dialog";
import { NEXT_PERIOD } from "./setting-copy";

type Save = ReturnType<typeof useAppraiserRuleOptions>["save"];

/**
 * How an appraiser rule reaches people: two choices.
 *
 * - **Which rule wins when a team rule and a job role rule name different
 *   appraisers for somebody.** Use neither (every company until it chooses), or let
 *   one level win. Two rules at one level that disagree stay a conflict whatever is
 *   chosen.
 * - **Whether a department's rule also covers the departments below it.** Off (every
 *   company until it chooses), or on, and the nearest department with a rule
 *   decides.
 *
 * A period reads both when it starts, so a change moves nobody in one that is
 * running.
 *
 * What each does today, and how many people it changes, is the server's sentence,
 * drawn as it came. Nothing here works out who a rule reaches or who would win. A
 * refusal is the server's own too: it will not let somebody change who appraises
 * themselves, and says so.
 */
export function AppraiserRows({
  view,
  save,
}: {
  view: ApiAppraiserRuleOptions;
  save: Save;
}) {
  const choosing = useOpened<true>();
  return (
    <>
      <SettingRows>
        <SettingRow
          stack
          label={PRECEDENCE_LABEL}
          note={view.precedence.sentence ?? undefined}
          value={precedenceLabel(view.appraiserRulePrecedence)}
          onOpen={() => choosing.show(true)}
        />
        <AskingSwitchRow
          label={REACH_LABEL}
          help={REACH_NOTE}
          description={view.reach.sentence ?? undefined}
          checked={view.departmentRulesReachSubDepartments}
          asksWhen
          title={REACH_ON_TITLE}
          body={REACH_ON_BODY}
          confirmLabel={REACH_ON_CONFIRM}
          save={(next) => save({ departmentRulesReachSubDepartments: next })}
        />
      </SettingRows>
      {view.when !== null && (
        <p className="mt-3 text-body-sm text-muted">{view.when}</p>
      )}
      {choosing.about && (
        <PrecedenceDialog
          key={choosing.key}
          open={choosing.open}
          chosen={view.appraiserRulePrecedence}
          onClose={choosing.close}
          save={save}
        />
      )}
    </>
  );
}

/**
 * Which rule wins. What letting one win does is written under it the moment it is
 * picked, so it is read before Save and there is no second question.
 */
function PrecedenceDialog({
  open,
  chosen,
  onClose,
  save,
}: {
  open: boolean;
  chosen: AppraiserRulePrecedence;
  onClose: () => void;
  save: Save;
}) {
  const [next, setNext] = useState(chosen);
  return (
    <SettingDialog
      open={open}
      onClose={onClose}
      title="When two rules disagree"
      applies={
        precedenceAsks(next)
          ? NEXT_PERIOD
          : `${NEXT_PERIOD} One that is running keeps the appraisers it was given.`
      }
      size="md"
      save={() =>
        next === chosen ? null : save({ appraiserRulePrecedence: next })
      }
    >
      <p className="text-body-sm text-body">{PRECEDENCE_NOTE}</p>
      <FieldSet legend={PRECEDENCE_LABEL}>
        <div className="flex flex-col gap-3">
          {PRECEDENCE_OPTIONS.map((one) => (
            <Radio
              key={one.value}
              name="appraiser-precedence"
              label={one.label}
              {...(next === one.value && precedenceAsks(one.value)
                ? { description: precedenceConfirmBody(one.value) }
                : {})}
              checked={next === one.value}
              onChange={() => setNext(one.value)}
            />
          ))}
        </div>
      </FieldSet>
    </SettingDialog>
  );
}
