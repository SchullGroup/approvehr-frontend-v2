"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  ButtonLink,
  EmptyState,
  Field,
  Input,
  LoadState,
  SuccessMoment,
  Textarea,
} from "@/components/ui";
import { DeclineList } from "@/components/performance/decline-trail";
import { WizardLink } from "@/components/performance/wizard-shell";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  performanceApi,
  type ApiGoal,
  type ApiObjectiveSubmitted,
} from "@/lib/api/performance";
import { goesDown } from "@/lib/performance/measure-problems";
import {
  draftFromGoal,
  goalChangesOf,
  hasProblems,
  keyResultBodyOf,
  needsPeriod,
  stepProblems,
  targetChangesOf,
  type ObjectiveDraft,
  type StepProblems,
  type TargetEdit,
} from "@/lib/performance/objective-wizard";
import { approvalWords } from "@/lib/performance/objective-queue";
import { useObjectiveDraft } from "@/lib/store/objective-draft";
import {
  useKpiMutations,
  useObjectiveMutations,
} from "@/lib/store/performance";
import { useSession } from "@/lib/store/session";
import { actionMessage } from "@/lib/use-action";
import { useFetched } from "@/lib/use-fetched";
import { mayEditGoal } from "../../goal-dialogs";
import { ownerWords } from "../list";
import { sentCopy } from "./add-objectives";
import { TargetFields } from "./objective-line";
import { DueField, PeriodField, SupportsField } from "./shared-fields";
import { useObjectiveChoices } from "./use-choices";

const TITLE = "Change this objective";

/**
 * An objective that was declined, or not sent yet, opened to be changed and
 * sent. What was said about it sits at the top, where it is being answered.
 * Only what is different is written.
 */
export function ChangeObjective({ id, back }: { id: string; back: string }) {
  const { isConnected } = useSession();
  const load = useCallback(
    (signal: AbortSignal) => performanceApi.goal(id, signal),
    [id],
  );
  const read = useFetched<ApiGoal>(`objective-edit:${id}`, isConnected, load);
  const goal = read.data;

  if (goal && mayEditGoal(goal)) {
    return <ChangeForm key={goal.id} goal={goal} back={back} />;
  }
  return (
    <>
      <PageHeader
        breadcrumb={[{ href: back, label: "Objectives" }]}
        title={TITLE}
      />
      <PageBody>
        <LoadState
          loading={read.loading}
          error={read.error}
          subject="the objective"
          onRetry={read.reload}
          missingMeans="record"
          skeleton="form"
        >
          <EmptyState
            art={null}
            title="This objective cannot be changed here"
            {...(goal
              ? {
                  description: goal.targetFrozen
                    ? "It is agreed, so it is fixed. Reopen it first."
                    : `It is ${approvalWords(goal).toLowerCase()}.`,
                }
              : {})}
            action={
              <ButtonLink
                variant="outline"
                href={goal ? `/performance/kpis/${goal.id}` : back}
              >
                {goal ? "Open the objective" : "Back to objectives"}
              </ButtonLink>
            }
          />
        </LoadState>
      </PageBody>
    </>
  );
}

function ChangeForm({ goal, back }: { goal: ApiGoal; back: string }) {
  const router = useRouter();
  const { user, actingId, employeeId } = useSession();
  const mutations = useKpiMutations();
  const objectives = useObjectiveMutations();
  const choices = useObjectiveChoices(goal.id);
  const kept = useObjectiveDraft(
    user?.id ?? (actingId || null),
    `edit:${goal.id}`,
  );
  const [draft, setDraft] = useState<ObjectiveDraft>(
    () => kept.kept?.draft ?? draftFromGoal(goal, employeeId),
  );
  const [resumed, setResumed] = useState(kept.kept !== null);
  const [problems, setProblems] = useState<StepProblems>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"send" | "save" | null>(null);
  const [targetAdded, setTargetAdded] = useState(false);
  const [finished, setFinished] = useState<
    "saved" | { answer: ApiObjectiveSubmitted | undefined } | null
  >(null);

  const { periods } = choices;
  const reviewCycleId = draft.periodId ?? "";
  const context = { reviewCycleId, openPeriods: periods.length };
  /* The period it is filed in is offered even once it stops taking new ones. */
  const listed =
    goal.reviewCycleId &&
    goal.reviewCycleName &&
    !periods.some((one) => one.id === goal.reviewCycleId)
      ? [{ id: goal.reviewCycleId, name: goal.reviewCycleName }, ...periods]
      : periods;

  const update = (patch: Partial<ObjectiveDraft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    setProblems({});
    setError(null);
    kept.keep(next, 0);
  };
  /* Which way a number should go is in the two numbers. */
  const directed = (): ObjectiveDraft => ({
    ...draft,
    countDown: draft.target === "NUMBER" && goesDown(draft.start, draft.value),
    targets: Object.fromEntries(
      Object.entries(draft.targets).map(([key, one]) => [
        key,
        {
          ...one,
          countDown: one.kind === "NUMBER" && goesDown(one.start, one.value),
        },
      ]),
    ),
  });

  const finish = async (how: "send" | "save") => {
    const all = directed();
    const existing = Object.keys(all.targets).length > 0;
    const found: StepProblems = {
      ...stepProblems("aim", all, context),
      ...(existing || (all.target !== null && all.target !== "LATER")
        ? stepProblems("target", all, context)
        : {}),
      ...stepProblems("period", all, context),
    };
    setProblems(found);
    if (hasProblems(found)) return;

    setBusy(how);
    setError(null);
    try {
      const changes = goalChangesOf(goal, all, {
        reviewCycleId,
        quarter: all.quarter,
      });
      if (Object.keys(changes).length > 0) {
        await mutations.updateGoal(goal.id, changes);
      }
      for (const [measureId, body] of targetChangesOf(goal, all)) {
        await mutations.updateKeyResult(measureId, body);
      }
      const added = goal.keyResults.length === 0 ? keyResultBodyOf(all) : null;
      if (added && !targetAdded) {
        await mutations.addKeyResult(goal.id, added);
        setTargetAdded(true);
      }
      kept.discard();
      if (how === "save") {
        setFinished("saved");
        return;
      }
      try {
        setFinished({ answer: await objectives.submit(goal.id) });
      } catch (caught) {
        setError(
          `The changes are saved, but it was not sent: ${actionMessage(caught, "the objective")}`,
        );
      }
    } catch (caught) {
      setError(actionMessage(caught, "the objective"));
    } finally {
      setBusy(null);
    }
  };

  if (finished) {
    const title = draft.title.trim();
    const said =
      finished === "saved"
        ? {
            title: `Changes to "${title}" are saved`,
            lead:
              goal.approval === "NEEDS_REVISION"
                ? "It stays declined until it is sent again."
                : "Nobody is asked to agree it until it is sent.",
          }
        : sentCopy(
            [{ title }],
            finished.answer ? [finished.answer] : [],
            choices.people,
          );
    return (
      <PageBody>
        <div className="flex min-h-[calc(100dvh-10rem)] flex-col items-center justify-center">
          <SuccessMoment
            headingLevel={1}
            align="center"
            focusHeading
            title={said.title}
            lead={said.lead}
            actions={
              <Button variant="primary" onClick={() => router.push(back)}>
                Back to objectives
              </Button>
            }
          />
        </div>
      </PageBody>
    );
  }

  const targets = Object.entries(draft.targets);
  const targeted = draft.target === "NUMBER" || draft.target === "DONE";

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: back, label: "Objectives" }]}
        title={TITLE}
        subline={ownerWords(goal)}
      />
      <PageBody>
        <form
          noValidate
          className="flex w-full max-w-3xl flex-col gap-8"
          onSubmit={(event) => {
            event.preventDefault();
            void finish("send");
          }}
        >
          {goal.approval === "NEEDS_REVISION" && goal.approvalNote && (
            <section aria-label="Feedback when it was declined">
              <h2 className="mb-2 text-body-sm font-medium text-muted">
                Feedback when it was declined
              </h2>
              <DeclineList goal={goal} />
            </section>
          )}
          {resumed && (
            <p className="text-body-sm text-muted">
              Carried on from where you left it.{" "}
              <button
                type="button"
                className="cursor-pointer font-medium text-accent-text underline-offset-4 hover:underline"
                onClick={() => {
                  kept.discard();
                  setDraft(draftFromGoal(goal, employeeId));
                  setResumed(false);
                }}
              >
                Start again
              </button>
            </p>
          )}

          <div className="flex flex-col gap-5">
            <Field
              label="Objective"
              {...(problems.title ? { error: problems.title } : {})}
            >
              <Input
                value={draft.title}
                onChange={(event) => update({ title: event.target.value })}
              />
            </Field>
            <Field label="Detail">
              <Textarea
                rows={2}
                value={draft.description}
                onChange={(event) =>
                  update({ description: event.target.value })
                }
              />
            </Field>
            {targets.map(([id, target]) => (
              <TargetFields
                key={id}
                target={target}
                problems={problems.targets?.[id]}
                onChange={(patch: Partial<TargetEdit>) =>
                  update({
                    targets: {
                      ...draft.targets,
                      [id]: { ...target, ...patch },
                    },
                  })
                }
              />
            ))}
            {targets.length === 0 &&
              (targeted ? (
                <TargetFields
                  target={{
                    ...draft,
                    kind: draft.target === "DONE" ? "DONE" : "NUMBER",
                  }}
                  problems={{
                    ...(problems.label ? { label: problems.label } : {}),
                    ...(problems.value ? { target: problems.value } : {}),
                  }}
                  onKind={(kind) => update({ target: kind })}
                  onChange={update}
                  onRemove={() => update({ target: null })}
                />
              ) : (
                <div>
                  <WizardLink onClick={() => update({ target: "NUMBER" })}>
                    Add a target
                  </WizardLink>
                </div>
              ))}
          </div>

          <div className="grid gap-4 border-t border-line pt-6 sm:grid-cols-2">
            {listed.length > 0 && (
              <PeriodField
                value={reviewCycleId}
                periods={listed}
                required={needsPeriod(draft, periods.length)}
                error={problems.period}
                onChange={(periodId) => update({ periodId })}
              />
            )}
            <DueField
              value={draft.quarter}
              quarters={choices.quarters}
              onChange={(quarter) => update({ quarter })}
            />
            <SupportsField
              value={draft.parentId}
              parents={choices.parents}
              loading={choices.parentsLoading}
              onChange={(parentId) => update({ parentId })}
            />
          </div>

          <div className="flex flex-col gap-3 border-t border-line pt-5">
            {error && (
              <p role="alert" className="text-body-sm text-danger-text">
                {error}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2.5 max-sm:[&>*]:flex-1">
              <Button
                type="submit"
                variant="primary"
                loading={busy === "send"}
                disabled={busy !== null || choices.periodsPending}
              >
                Send to be agreed
              </Button>
              <Button
                type="button"
                variant="ghost"
                loading={busy === "save"}
                disabled={busy !== null || choices.periodsPending}
                onClick={() => void finish("save")}
              >
                Save without sending
              </Button>
            </div>
          </div>
        </form>
      </PageBody>
    </>
  );
}
