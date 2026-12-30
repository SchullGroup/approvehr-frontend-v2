"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog, useToast, type RowActionItem } from "@/components/ui";
import type { ApiGoal, ApiKeyResult } from "@/lib/api/performance";
import { isDoneMeasure } from "@/lib/api/performance";
import { newObjectiveHref } from "@/lib/performance/objective-wizard";
import { useAssistantAvailable } from "@/lib/store/ai";
import { useFeatures } from "@/lib/store/features";
import {
  mayBeSubmitted,
  useKpiMutations,
  useObjectiveMutations,
} from "@/lib/store/performance";
import { useSession } from "@/lib/store/session";
import { useAction } from "@/lib/use-action";
import { ApprovalReasonDialog } from "../approval-dialogs";
import type { MeasureConfirmActions } from "../done-measure";
import {
  AddMeasureDialog,
  AssignKpiDialog,
  deleteBlocker,
  DeleteGoalDialog,
  EditGoalDialog,
  mayEditGoal,
  StopKpiDialog,
} from "../goal-dialogs";
import { goalFacts, takesReadings } from "../goal-facts";
import { kpisAssignedSaid, sharedSaid, type Said } from "../objective-copy";
import { PlanWorkDialog } from "../plan-work-dialog";
import { SendForAgreementDialog } from "../send-for-agreement";
import { UpdateProgressDialog } from "./update-progress";

type Asked =
  | "send"
  | "progress"
  | "target"
  | "edit"
  | "assign"
  | "done"
  | "reopen"
  | "plan"
  | "stop"
  | "delete";

export type ObjectiveLead =
  { label: string; href: string } | { label: string; onSelect: () => void };

/** The targets somebody types a number for. */
export const numberTargets = (goal: ApiGoal): ApiKeyResult[] =>
  goal.keyResults.filter((measure) => !isDoneMeasure(measure));

/**
 * Everything that can be done to one objective: the one thing to do next, the
 * rest for the menu, and the dialogs they open. What is offered follows the
 * API's own rules, so nothing here can only refuse.
 */
export function useObjectiveActions({
  goal,
  canAssign,
  reload,
}: {
  goal: ApiGoal;
  /** Whether there is anybody to give an objective under this one to. */
  canAssign: boolean;
  reload: () => void;
}): {
  lead: ObjectiveLead | null;
  menu: RowActionItem[];
  measureConfirm: MeasureConfirmActions;
  addTarget: (() => void) | null;
  addPeriod: (() => void) | null;
  dialogs: React.ReactNode;
} {
  const router = useRouter();
  const toast = useToast();
  const action = useAction();
  const { actingId } = useSession();
  const mutations = useKpiMutations();
  const objectives = useObjectiveMutations();
  const assistant = useAssistantAvailable();
  const features = useFeatures();
  const [asked, setAsked] = useState<Asked | null>(null);
  const close = () => setAsked(null);
  const ask = (what: Asked) => () => setAsked(what);

  const { done, canShare, noPeriod } = goalFacts(goal);
  const editable = mutations.editable;
  const mayEdit = editable && mayEditGoal(goal);
  const agreed = goal.approval === "AGREED";
  const measured = numberTargets(goal);
  const readable = !done && takesReadings(goal) && measured.length > 0;

  /* Something this page cannot show has happened: say it once, quietly. */
  const say = (said: Said) =>
    toast.push({
      title: said.title,
      tone: said.tone ?? "success",
      ...(said.detail ? { detail: said.detail } : {}),
    });

  /* Every write on this page ends with the page itself showing the result, so
     nothing is announced; only a refusal is. */
  const run = async <T,>(
    act: () => Promise<T>,
    options: { onDone?: (value: T) => void } = {},
  ): Promise<boolean> => {
    const outcome = await action.run(act, {
      subject: "the objective",
      onDone: (value) => {
        options.onDone?.(value);
        reload();
      },
    });
    if (outcome.ok) close();
    return outcome.ok;
  };

  const resend =
    mayBeSubmitted(goal) && goal.approval === "NEEDS_REVISION" && mayEdit;
  const send = mayBeSubmitted(goal) && !resend;
  const allMet =
    goal.keyResults.length > 0 && goal.keyResults.every((one) => one.met);
  const mayFinish = editable && !done && takesReadings(goal);

  const lead: ObjectiveLead | null = resend
    ? { label: "Edit and resend", href: newObjectiveHref({ edit: goal.id }) }
    : send
      ? {
          label:
            goal.approval === "NEEDS_REVISION"
              ? "Send it again"
              : "Send to be agreed",
          onSelect: ask("send"),
        }
      : mayFinish && agreed && allMet
        ? { label: "Mark done", onSelect: ask("done") }
        : readable
          ? { label: "Update progress", onSelect: ask("progress") }
          : null;

  const menu: RowActionItem[] = [];
  const offer = (label: string, what: Asked) => {
    if (lead?.label !== label) menu.push({ label, onSelect: ask(what) });
  };
  if (readable) offer("Update progress", "progress");
  if (mayFinish) offer("Mark done", "done");
  if (editable && !goal.targetFrozen) offer("Add a target", "target");
  if (mayEdit) offer("Edit", "edit");
  if (agreed && !done) {
    offer("Reopen the objective", "reopen");
    if (assistant.available && features.projects) offer("Plan work", "plan");
  }
  if (editable) {
    menu.push({
      label: "Add objectives under this",
      href: newObjectiveHref({
        parent: goal.id,
        back: `/performance/kpis/${goal.id}`,
      }),
    });
    if (goal.ownerId === null && canAssign) {
      offer("Give an objective to people", "assign");
    }
    if (canShare) {
      menu.push({
        label: "Tell the people affected",
        onSelect: () =>
          void run(() => mutations.shareGoal(goal.id), {
            onDone: (result) => say(sharedSaid(goal.title, result.shared)),
          }),
      });
    }
    const last: RowActionItem[] = [];
    if (!done) {
      last.push({ label: "Stop this objective", onSelect: ask("stop") });
    }
    if (deleteBlocker(goal) === null) {
      last.push({
        label: "Delete",
        tone: "danger",
        onSelect: ask("delete"),
      });
    }
    if (last.length > 0) menu.push("separator", ...last);
  }

  const measureConfirm: MeasureConfirmActions = {
    confirm: (measureId, note) =>
      run(() => mutations.confirmMeasure(measureId, note)),
    unconfirm: (measureId) => run(() => mutations.unconfirmMeasure(measureId)),
  };

  const unmet = goal.keyResults.filter((measure) => !measure.met).length;

  const dialogs = (
    <>
      <UpdateProgressDialog
        open={asked === "progress"}
        goalId={goal.id}
        measures={measured}
        onClose={close}
        onRecord={(measureId, value, note) =>
          mutations.recordProgress(measureId, value, note)
        }
        onSaved={reload}
      />
      <AssignKpiDialog
        open={asked === "assign"}
        parent={{
          id: goal.id,
          title: goal.title,
          departmentId: goal.departmentId,
          dueQuarter: goal.dueQuarter,
        }}
        onClose={close}
        onAssign={async (parentId, body) => {
          const result = await mutations.assignObjective(parentId, body);
          say(
            kpisAssignedSaid({
              owners: result.created.flatMap((one) =>
                one.ownerName ? [one.ownerName] : [],
              ),
              alreadyHad: result.alreadyHad.map((one) => one.name),
              parentTitle: goal.title,
            }),
          );
          reload();
          close();
          return result;
        }}
      />
      <AddMeasureDialog
        open={asked === "target"}
        goalTitle={goal.title}
        onClose={close}
        onAdd={async (body) => {
          await run(() => mutations.addKeyResult(goal.id, body));
        }}
      />
      <StopKpiDialog
        open={asked === "stop"}
        goalTitle={goal.title}
        onClose={close}
        onStop={async (reason) => {
          const outcome = await action.run(
            () => mutations.cancelGoal(goal.id, reason),
            {
              success: "Stopped",
              subject: "the objective",
              notice: (stopped) => stopped.note,
              onDone: reload,
            },
          );
          if (outcome.ok) close();
        }}
      />
      <EditGoalDialog
        goal={goal}
        open={asked === "edit"}
        onClose={close}
        onSave={(id, body) => run(() => mutations.updateGoal(id, body))}
      />
      <DeleteGoalDialog
        goal={goal}
        open={asked === "delete"}
        onClose={close}
        onDelete={async () => {
          const outcome = await action.run(
            () => mutations.deleteGoal(goal.id),
            { success: `"${goal.title}" deleted`, subject: "the objective" },
          );
          if (outcome.ok) router.replace("/performance/kpis");
          return outcome.ok;
        }}
      />
      <ApprovalReasonDialog
        act={asked === "reopen" ? "revise" : null}
        goalTitle={goal.title}
        open={asked === "reopen"}
        onClose={close}
        onConfirm={async (reason) => {
          /* Thrown on purpose: the dialog says a refusal beside its button. */
          await objectives.revise(goal.id, reason);
          reload();
          close();
        }}
      />
      <SendForAgreementDialog
        goal={asked === "send" ? goal : null}
        viewerId={actingId}
        onClose={close}
        send={async (sending) => {
          const outcome = await action.run(
            () => objectives.submit(sending.id),
            { onDone: reload },
          );
          return outcome.ok ? { value: outcome.value } : null;
        }}
      />
      <ConfirmDialog
        open={asked === "done"}
        onClose={close}
        title={`Mark "${goal.title}" done?`}
        confirmLabel="Mark done"
        tone="primary"
        onConfirm={async () => {
          await run(() => mutations.completeGoal(goal.id));
        }}
        body={
          unmet > 0
            ? `${String(unmet)} of its targets ${unmet === 1 ? "is" : "are"} not met. The numbers stay as they are.`
            : "Its progress becomes 100%."
        }
      />
      {asked === "plan" && <PlanWorkDialog goal={goal} open onClose={close} />}
    </>
  );

  return {
    lead,
    menu,
    measureConfirm,
    addTarget: editable && !goal.targetFrozen ? ask("target") : null,
    addPeriod: noPeriod && mayEdit ? ask("edit") : null,
    dialogs,
  };
}
