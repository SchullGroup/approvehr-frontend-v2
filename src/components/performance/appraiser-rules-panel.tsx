"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import {
  Button,
  ConfirmDialog,
  Field,
  LoadState,
  RowActions,
  Select,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TextLink,
  TH,
  THead,
  TR,
} from "@/components/ui";
import { rowClick } from "@/components/ui/table";
import {
  weightLabel,
  type ApiAppraiserRule,
  type AppraiserRuleKind,
} from "@/lib/api/performance";
import { AppraiserSetDialog } from "@/components/performance/appraiser-set-dialog";
import {
  RULES_POINTER,
  RULES_POINTER_LINK,
} from "@/lib/performance/appraiser-rule-options";
import { useCan } from "@/lib/permissions";
import { useDepartments } from "@/lib/store/departments";
import { useJobRoles } from "@/lib/store/job-roles";
import {
  useStandingAppraiserMutations,
  type useAppraiserRules,
} from "@/lib/store/performance";
import { useTeams } from "@/lib/store/teams";
import { actionMessage } from "@/lib/use-action";

/**
 * Rules for groups: who appraises everybody in a team, a job role or a department, in every period.
 *
 * ## What a rule is, and where it sits
 *
 * A person's own setting beats a rule. A team or job role rule beats a department rule, and a department
 * rule beats the reporting line. A rule is read **when a period starts** and never moves anybody in a period
 * that is already running, so a mark can still be explained from the period that produced it. The words
 * on this card say that once, and the server writes every other sentence: who a rule reaches, how many it
 * is the one for, and what is wrong with it.
 *
 * ## What it does not decide
 *
 * Whether two rules disagree, whether a rule reaches somebody, and who may change it are the server's. A
 * button is drawn only for somebody who holds the settings permission; the server still refuses somebody
 * who is in the group, appraised by somebody in it, or changing the HR manager's appraiser without being the
 * Owner, in its own sentence, which is shown as it came.
 *
 * ## Absent is not none
 *
 * A server with no rules answers 404 and the card is not drawn (`available`), which is not the same as "no
 * rules yet".
 */

const KIND_WORD: Record<AppraiserRuleKind, string> = {
  TEAM: "Team",
  JOB_ROLE: "Job role",
  DEPARTMENT: "Department",
};

const people = (count: number) =>
  count === 1 ? "1 person" : `${count} people`;

const names = (rule: ApiAppraiserRule): string =>
  rule.appraisers
    .map((one) =>
      rule.appraisers.length > 1
        ? `${one.appraiserName} ${weightLabel(one.weightBp)}`
        : one.appraiserName,
    )
    .join(", ");

/** What is wrong with a rule, in words, or nothing. */
function marksOf(rule: ApiAppraiserRule): string[] {
  const marks: string[] = [];
  if (rule.archived) {
    marks.push(
      `${rule.scopeName} has been archived, so this rule applies to nobody. Change it or remove it.`,
    );
  }
  const gone = rule.appraisers.filter((one) => one.unavailable);
  if (gone.length > 0) {
    marks.push(
      `${gone.map((one) => one.appraiserName).join(", ")} ${
        gone.length > 1 ? "have" : "has"
      } left, so this rule is not used until it is changed.`,
    );
  }
  if (rule.conflicts > 0) {
    marks.push(
      `${people(rule.conflicts)} in it ${
        rule.conflicts === 1 ? "is" : "are"
      } also covered by a rule that names different appraisers, so neither rule is used for them.`,
    );
  }
  return marks;
}

export function AppraiserRulesPanel({
  read,
  onChanged,
}: {
  /** The one read of the rules, which the page above also needs to know they exist. */
  read: ReturnType<typeof useAppraiserRules>;
  onChanged?: () => void;
}) {
  const canManage = useCan("MANAGE_SETTINGS");
  const { rules, loading, error, available, reload } = read;
  const { setRule } = useStandingAppraiserMutations();

  const [editing, setEditing] = useState<ApiAppraiserRule | "new" | null>(null);
  const [removing, setRemoving] = useState<ApiAppraiserRule | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  if (!available) return null;

  const changed = () => {
    reload();
    onChanged?.();
  };

  const remove = () => {
    if (!removing) return;
    setRemoveBusy(true);
    setRefused(null);
    void (async () => {
      try {
        await setRule(removing.kind, removing.scopeId, []);
        setRemoving(null);
        changed();
      } catch (caught) {
        setRefused(actionMessage(caught));
      } finally {
        setRemoveBusy(false);
      }
    })();
  };

  const list = rules ?? [];
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <p className="max-w-prose text-body-sm text-muted">
          One appraiser for everybody in a team, a job role or a department.
          Read when a period starts. A person&apos;s own setting beats a rule,
          and a rule beats the reporting line.
        </p>
        {canManage && (
          <Button variant="outline" onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" className="size-4" />
            Add a rule
          </Button>
        )}
      </div>
      <LoadState
        loading={loading}
        error={error}
        subject="the appraiser rules"
        onRetry={reload}
        hasData={rules !== null}
        skeleton="table"
      >
        {list.length === 0 ? (
          <p className="text-body-sm text-ink">No rules yet</p>
        ) : (
          <TableWrap caption="Rules for groups">
            <THead>
              <TH>Group</TH>
              <TH>Appraiser</TH>
              <TH align="right">People</TH>
              {canManage && (
                <TH align="right">
                  <span className="sr-only">Actions</span>
                </TH>
              )}
            </THead>
            <TBody>
              {list.map((rule) => (
                <TR
                  key={`${rule.kind}:${rule.scopeId}`}
                  interactive={canManage}
                  {...(canManage
                    ? { onClick: rowClick(() => setEditing(rule)) }
                    : {})}
                >
                  <TDPrimary
                    title={rule.scopeName}
                    subtitle={KIND_WORD[rule.kind]}
                    mark={marksOf(rule)}
                  />
                  <TD className="text-ink">{names(rule)}</TD>
                  <TD align="right" className="tabular whitespace-nowrap">
                    {rule.usedFor === rule.members
                      ? rule.members
                      : `${String(rule.usedFor)} of ${String(rule.members)}`}
                  </TD>
                  {canManage && (
                    <TD align="right">
                      <RowActions
                        label={`More actions for ${rule.scopeName}`}
                        items={[
                          { label: "Change", onSelect: () => setEditing(rule) },
                          {
                            label: "Remove",
                            tone: "danger",
                            onSelect: () => setRemoving(rule),
                          },
                        ]}
                      />
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
          </TableWrap>
        )}
      </LoadState>
      {/* A link to a page the reader may not use would be a dead control, so it is offered to the people
          who can change settings. */}
      {canManage && (
        <p className="text-body-sm text-muted">
          {RULES_POINTER}{" "}
          <TextLink href="/settings/performance?tab=appraisers">
            {RULES_POINTER_LINK}
          </TextLink>
        </p>
      )}

      {editing !== null && (
        <RuleDialog
          key={editing === "new" ? "new" : `${editing.kind}:${editing.scopeId}`}
          rule={editing === "new" ? null : editing}
          taken={new Set(list.map((rule) => `${rule.kind}:${rule.scopeId}`))}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            changed();
          }}
        />
      )}

      <ConfirmDialog
        open={removing !== null}
        onClose={() => {
          setRemoving(null);
          setRefused(null);
        }}
        notice={refused}
        title={`Remove the rule for ${removing?.scopeName ?? "this group"}?`}
        tone="danger"
        confirmLabel="Remove the rule"
        loading={removeBusy}
        onConfirm={remove}
        body="Everybody in it follows their own setting or the reporting line from the next period that starts. A period that is already running keeps the appraisers it started with."
      />
    </div>
  );
}

/** Adding a rule or changing one: which group, then the appraisers. */
function RuleDialog({
  rule,
  taken,
  onClose,
  onSaved,
}: {
  rule: ApiAppraiserRule | null;
  /** `kind:scopeId` of every group that already has a rule, which Add does not offer again. */
  taken: ReadonlySet<string>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { setRule } = useStandingAppraiserMutations();
  const teams = useTeams();
  const jobRoles = useJobRoles();
  const departments = useDepartments();

  const [kind, setKind] = useState<AppraiserRuleKind>(rule?.kind ?? "TEAM");
  const [scopeId, setScopeId] = useState(rule?.scopeId ?? "");

  /* Only the groups that are in use and have no rule yet: a group that has one is changed from its row. */
  const options = useMemo(() => {
    const free = (id: string) => !taken.has(`${kind}:${id}`);
    if (kind === "TEAM") {
      return teams.teams
        .filter((one) => !one.archived && free(one.id))
        .map((one) => ({ id: one.id, name: one.name }));
    }
    if (kind === "JOB_ROLE") {
      return jobRoles.roles
        .filter((one) => !one.archived && free(one.id))
        .map((one) => ({ id: one.id, name: one.title }));
    }
    return departments.flat
      .filter((one) => free(one.id))
      .map((one) => ({ id: one.id, name: one.name }));
  }, [kind, taken, teams.teams, jobRoles.roles, departments.flat]);

  const word = KIND_WORD[kind].toLowerCase();

  return (
    <AppraiserSetDialog
      title={rule ? `Who appraises ${rule.label}` : "Add a rule"}
      description="Everybody in the group gets these appraisers when a period starts, unless they have their own."
      subjectId={null}
      initial={(rule?.appraisers ?? []).map((one) => ({
        appraiserId: one.appraiserId,
        role: one.role,
        weightBp: one.weightBp,
        note: one.note,
      }))}
      startWith={null}
      emptyNote={{
        title: "This removes the rule",
        body: "With nobody listed, saving removes the rule. Everybody in the group follows their own setting or the reporting line again.",
      }}
      saveLabel={rule ? "Save the rule" : "Add the rule"}
      blocked={scopeId === "" ? `Choose the ${word} this rule is for.` : null}
      onSave={(entries) => setRule(kind, scopeId, entries)}
      onSaved={onSaved}
      onClose={onClose}
    >
      {rule === null && (
        <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
          <Field label="Kind of group" required>
            <Select
              value={kind}
              onChange={(event) => {
                setKind(event.target.value as AppraiserRuleKind);
                setScopeId("");
              }}
            >
              <option value="TEAM">Team</option>
              <option value="JOB_ROLE">Job role</option>
              <option value="DEPARTMENT">Department</option>
            </Select>
          </Field>
          <Field label={KIND_WORD[kind]} required>
            <Select
              value={scopeId}
              onChange={(event) => setScopeId(event.target.value)}
            >
              <option value="">Choose a {word}</option>
              {options.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      )}
    </AppraiserSetDialog>
  );
}
