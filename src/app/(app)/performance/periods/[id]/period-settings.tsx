"use client";

import { useState } from "react";
import { ButtonLink, Checkbox, Switch, useToast } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { LedgerSection } from "@/components/ui/ledger";
import type { ApiCycle } from "@/lib/api/performance";
import {
  COMMENTS_SETTING,
  COMMENTS_SETTING_FIXED,
  COMMENT_NEVER_SCORED,
} from "@/lib/performance/answer-comments";
import {
  APPRAISE_HR_MANAGER_LABEL,
  APPRAISE_OWNER_LABEL,
  GROUP_COMBINES,
  LEFT_OUT_HELP,
  MANAGERS_ONLY_HELP,
  groupOf,
} from "@/lib/performance/period-group";
import type { useAppraiserTiers } from "@/lib/store/appraiser-tiers";
import { useJobRoles } from "@/lib/store/job-roles";
import { useCycleMutations } from "@/lib/store/performance";
import { useTeams } from "@/lib/store/teams";
import { actionMessage } from "@/lib/use-action";
import type { AdvancedRead } from "./advanced-settings-dialog";
import { GroupPicker, PeriodWhoSummary } from "./period-group";
import { PeriodWeightsSection } from "./period-weights-section";

/**
 * How the score is made up, who the period appraises and what its form allows.
 * Who and what are fixed once it starts, because forms were written from them,
 * so after that they are read and not changed.
 */
export function PeriodSettings({
  period,
  draft,
  onChanged,
  advanced,
  onOpenAdvanced,
  tiers,
}: {
  period: ApiCycle;
  draft: boolean;
  onChanged: () => void;
  advanced: AdvancedRead;
  onOpenAdvanced: () => void;
  /** Who appraises by tier, where this server has tiers and the period uses them. */
  tiers: ReturnType<typeof useAppraiserTiers>["map"];
}) {
  /* Read here and not in each list, so both lists are drawn from one read of the
     catalogue. Archived ones are left out: a new period cannot be limited to one. */
  const group = groupOf(period);
  const roles = useJobRoles();
  const teams = useTeams();
  const roleOptions = roles.roles
    .filter((one) => !one.archived)
    .map((one) => ({ id: one.id, label: one.title }));
  const teamOptions = teams.teams
    .filter((one) => !one.archived)
    .map((one) => ({ id: one.id, label: one.name }));
  const toggle = { cycleId: period.id, onChanged };
  return (
    <div className="flex max-w-2xl flex-col gap-12">
      <PeriodWeightsSection
        period={period}
        onChanged={onChanged}
        advanced={advanced}
        onOpenAdvanced={onOpenAdvanced}
      />

      {tiers?.inUse === true && (
        <LedgerSection
          title="Who appraises whom"
          action={
            <ButtonLink
              href={`/performance/appraisers?period=${period.id}`}
              variant="outline"
              size="sm"
            >
              Review
            </ButtonLink>
          }
        >
          <p className="text-body-sm text-muted">
            {tiers.summary ?? "By tier, from the reporting line."}
          </p>
        </LedgerSection>
      )}

      {draft ? (
        <>
          <LedgerSection title="Who is appraised">
            <div className="flex flex-col gap-4 border-t border-line pt-4">
              <PeriodToggle
                {...toggle}
                field="appraiseOwner"
                label={APPRAISE_OWNER_LABEL}
                help={LEFT_OUT_HELP}
                checked={period.appraiseOwner}
              />
              <PeriodToggle
                {...toggle}
                field="appraiseHrManager"
                label={APPRAISE_HR_MANAGER_LABEL}
                checked={period.appraiseHrManager}
              />
              {group !== null && (
                <>
                  <PeriodToggle
                    {...toggle}
                    field="appraiseManagersOnly"
                    label="Appraise only the people who lead others"
                    help={`${MANAGERS_ONLY_HELP} ${GROUP_COMBINES}`}
                    checked={group.managersOnly}
                  />
                  <GroupPicker
                    {...toggle}
                    field="jobRoleIds"
                    title="Only these job roles"
                    any="Any job role"
                    options={roleOptions}
                    selected={group.jobRoleIds}
                    unlisted="A job role that is not listed"
                  />
                  <GroupPicker
                    {...toggle}
                    field="teamIds"
                    title="Only these teams"
                    any="Any team"
                    options={teamOptions}
                    selected={group.teamIds}
                    unlisted="A team that is not listed"
                  />
                </>
              )}
            </div>
          </LedgerSection>

          <LedgerSection title="The form">
            <div className="flex flex-col gap-4 border-t border-line pt-4">
              <PeriodToggle
                {...toggle}
                field="managersCanAddQuestions"
                label="Let managers add their own questions, scoped to their team"
                checked={period.managersCanAddQuestions}
              />
              {/* Absent where the server does not send it, which is not "off". */}
              {period.allowAnswerComments !== undefined && (
                <PeriodToggle
                  {...toggle}
                  field="allowAnswerComments"
                  label={COMMENTS_SETTING}
                  help={COMMENT_NEVER_SCORED}
                  checked={period.allowAnswerComments}
                />
              )}
              <PeriodToggle
                {...toggle}
                field="askPotential"
                label="Managers say how far each person could go"
                checked={period.askPotential !== false}
              />
            </div>
          </LedgerSection>
        </>
      ) : (
        <>
          <PeriodWhoSummary period={period} />
          {period.allowAnswerComments !== undefined && (
            <LedgerSection title="The form">
              <div className="border-t border-line pt-4">
                <Switch
                  label={COMMENTS_SETTING}
                  description={`${COMMENT_NEVER_SCORED} ${COMMENTS_SETTING_FIXED}`}
                  checked={period.allowAnswerComments}
                  disabled
                />
              </div>
            </LedgerSection>
          )}
        </>
      )}
    </div>
  );
}

/** One tick, saved the moment it is flipped. */
function PeriodToggle({
  cycleId,
  field,
  label,
  help,
  checked,
  onChanged,
}: {
  cycleId: string;
  field:
    | "appraiseOwner"
    | "appraiseHrManager"
    | "appraiseManagersOnly"
    | "managersCanAddQuestions"
    | "allowAnswerComments"
    | "askPotential";
  label: string;
  /** What the choice does, for the once it is needed. */
  help?: string;
  checked: boolean;
  onChanged: () => void;
}) {
  const periods = useCycleMutations();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const toggle = async (next: boolean) => {
    setBusy(true);
    try {
      await periods.updateCycle(cycleId, { [field]: next });
      onChanged();
    } catch (caught) {
      toast.push({
        title: "That did not save",
        tone: "danger",
        detail: actionMessage(caught),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-start gap-1.5">
      <Checkbox
        label={label}
        checked={checked}
        disabled={busy}
        onChange={(event) => void toggle(event.target.checked)}
      />
      {help && <InfoTooltip label={`More about: ${label}`} text={help} />}
    </div>
  );
}
