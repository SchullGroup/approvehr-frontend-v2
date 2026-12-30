"use client";

import { useCallback, useMemo, useState } from "react";
import {
  Button,
  ConfirmDialog,
  Field,
  Input,
  LEDGER_TABLE,
  LoadState,
  Modal,
  Picker,
  Select,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  useToast,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import { performanceApi } from "@/lib/api/performance";
import {
  workTrackersApi,
  type ApiGoalMappingRule,
  type ApiWorkTrackerConnectionDetail,
  type GoalRuleMatch,
} from "@/lib/api/work-trackers";
import { useSession } from "@/lib/store/session";
import { useRemoteProjects, type ListRead } from "@/lib/store/work-trackers";
import { useFetched } from "@/lib/use-fetched";
import { RowMenu } from "../../../../people/attendance/page-menu";
import { TERMS } from "./terms";

/**
 * Which work counts towards which objective. Each finished item is filed there
 * as evidence, for the person's manager to confirm.
 */
export function RulesPanel({
  connection,
  rules,
  onChanged,
}: {
  connection: ApiWorkTrackerConnectionDetail;
  rules: ListRead<ApiGoalMappingRule>;
  onChanged: () => void;
}) {
  const terms = TERMS[connection.provider];
  /* Asana, ClickUp, monday and Trello key their projects by id; show names. */
  const remote = useRemoteProjects(
    connection.id,
    connection.status === "ACTIVE",
  );
  const projectName = useMemo(
    () => new Map(remote.projects.map((p) => [p.key, p.name])),
    [remote.projects],
  );
  const adding = useOpened<true>();
  const removing = useOpened<ApiGoalMappingRule>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const work = (rule: ApiGoalMappingRule): string =>
    rule.matchType === "PROJECT"
      ? (projectName.get(rule.matchValue) ?? rule.matchValue)
      : rule.matchValue;

  async function remove() {
    if (!removing.about) return;
    setBusy(true);
    setRefused(null);
    try {
      await workTrackersApi.deleteRule(connection.id, removing.about.id);
      onChanged();
      removing.close();
    } catch (caught) {
      setRefused(reasonOf(caught, "That did not work. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body-sm text-muted">
          Finished work is filed under the objective for a manager to confirm.
        </p>
        {rules.items !== null && (
          <Button variant="outline" size="sm" onClick={() => adding.show(true)}>
            Add a rule
          </Button>
        )}
      </div>
      <LoadState
        loading={rules.items === null && !rules.error}
        error={rules.error}
        subject="the rules"
        onRetry={rules.reload}
        hasData={(rules.items?.length ?? 0) > 0}
        skeleton="table"
      >
        {rules.items?.length === 0 ? (
          <p className="border-t border-line py-4 text-body-sm text-muted">
            No rules yet
          </p>
        ) : (
          <TableWrap
            caption="Which work counts towards which objective"
            className={LEDGER_TABLE}
          >
            <THead>
              <TH>Work in</TH>
              <TH>Counts towards</TH>
              <TH align="right">
                <span className="sr-only">Actions</span>
              </TH>
            </THead>
            <TBody>
              {(rules.items ?? []).map((rule) => (
                <TR key={rule.id}>
                  <TDPrimary
                    title={work(rule)}
                    subtitle={
                      terms.matches[rule.matchType]?.label ?? rule.matchType
                    }
                  />
                  <TD>{rule.goal.title}</TD>
                  <TD align="right">
                    <RowMenu
                      label={`More for ${work(rule)}`}
                      items={[
                        {
                          label: "Remove",
                          tone: "danger",
                          onSelect: () => {
                            setRefused(null);
                            removing.show(rule);
                          },
                        },
                      ]}
                    />
                  </TD>
                </TR>
              ))}
            </TBody>
          </TableWrap>
        )}
      </LoadState>

      {adding.about && (
        <AddRule
          key={adding.key}
          open={adding.open}
          connection={connection}
          projectName={projectName}
          onClose={adding.close}
          onAdded={() => {
            adding.close();
            onChanged();
          }}
        />
      )}

      <ConfirmDialog
        open={removing.open}
        onClose={removing.close}
        title={`Remove the rule for ${removing.about ? work(removing.about) : "this work"}?`}
        confirmLabel="Remove rule"
        loading={busy}
        notice={refused}
        body={`New work there stops counting towards ${removing.about?.goal.title ?? "the objective"}. What was already added as evidence stays.`}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

function AddRule({
  connection,
  projectName,
  open,
  onClose,
  onAdded,
}: {
  connection: ApiWorkTrackerConnectionDetail;
  projectName: Map<string, string>;
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  const toast = useToast();
  const { isConnected } = useSession();
  const terms = TERMS[connection.provider];
  const kinds = Object.keys(terms.matches) as GoalRuleMatch[];
  const loadGoals = useCallback(
    (signal: AbortSignal) =>
      performanceApi.goals({ approval: "AGREED", pageSize: 100 }, signal),
    [],
  );
  const goals = useFetched("wt-rule-goals", isConnected, loadGoals);
  const goalOptions = useMemo(
    () =>
      /* Personal objectives too: a rule pointed at one person's KPI counts
         their own tickets towards it, which is how a team without a shared
         department objective uses this. */
      (goals.data?.data ?? []).map((goal) => ({
        value: goal.id,
        label: goal.title,
        hint:
          goal.level === "company"
            ? "Company"
            : goal.level === "personal"
              ? (goal.ownerName ?? "Personal")
              : (goal.departmentName ?? "Department"),
      })),
    [goals.data],
  );

  const [matchType, setMatchType] = useState<GoalRuleMatch>("PROJECT");
  const [matchValue, setMatchValue] = useState("");
  const [goalId, setGoalId] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function add() {
    setBusy(true);
    setRefused(null);
    try {
      const { linked } = await workTrackersApi.createRule(connection.id, {
        matchType,
        matchValue: matchValue.trim(),
        goalId,
      });
      /* On people's records, not on this page. */
      if (linked > 0)
        toast.push({
          tone: "info",
          title: "Rule added",
          detail: `${String(linked)} of this week's finished tickets were added as evidence straight away.`,
        });
      onAdded();
    } catch (caught) {
      setRefused(reasonOf(caught));
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Add a rule"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={!matchValue.trim() || !goalId}
            loading={busy}
            onClick={() => void add()}
          >
            Add rule
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {kinds.length > 1 && (
          <Field label="Find work by">
            <Select
              value={matchType}
              onChange={(e) => {
                setMatchType(e.target.value as GoalRuleMatch);
                setMatchValue("");
              }}
            >
              {kinds.map((kind) => (
                <option key={kind} value={kind}>
                  {terms.matches[kind]?.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={terms.matches[matchType]?.label ?? "Value"}>
          {matchType === "PROJECT" && connection.selectedProjects.length > 0 ? (
            <Select
              value={matchValue}
              onChange={(e) => setMatchValue(e.target.value)}
              placeholder={`Choose a ${terms.unit}`}
            >
              {connection.selectedProjects.map((key) => (
                <option key={key} value={key}>
                  {projectName.get(key) ?? key}
                </option>
              ))}
            </Select>
          ) : (
            <Input
              value={matchValue}
              onChange={(e) => setMatchValue(e.target.value)}
              placeholder={
                matchType === "PROJECT"
                  ? `Choose ${terms.units.toLowerCase()} first`
                  : (terms.matches[matchType]?.placeholder ?? "")
              }
            />
          )}
        </Field>
        <Field
          label="Counts towards"
          help="A person's own objective, or a company or department one with their objective beneath it."
        >
          <Picker
            value={goalId}
            onChange={setGoalId}
            options={goalOptions}
            loading={goals.loading}
            placeholder="Choose an agreed objective"
          />
        </Field>
        <Refusal>{refused}</Refusal>
      </div>
    </Modal>
  );
}
