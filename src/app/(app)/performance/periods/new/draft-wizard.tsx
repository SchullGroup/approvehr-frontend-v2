"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import {
  ConfirmDialog,
  Disclosure,
  EmptyState,
  Field,
  IconButton,
  Input,
  Spinner,
  Textarea,
  useToast,
} from "@/components/ui";
import { Fact, Facts } from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { WizardShell } from "@/components/performance/wizard-shell";
import { ApiError } from "@/lib/api/client";
import type { ApiGrounding, ApiSuggestion } from "@/lib/api/ai";
import { useCan } from "@/lib/permissions";
import {
  useAssistantAvailable,
  usePeriodGoalDraft,
  usePeriodQuestionDraft,
} from "@/lib/store/ai";
import {
  useCycleMutations,
  useKpiMutations,
  useScoringWeights,
} from "@/lib/store/performance";
import { useStructureOrigin } from "@/lib/store/structure-origin";
import {
  PeriodWeights,
  companyPartsOf,
  periodWeightsProblem,
  weightsFromText,
  weightsToText,
  type WeightText,
} from "@/components/performance/period-weights";
import { weightSetFromRows } from "@/lib/api/performance";
import { DueTimeField } from "@/components/performance/due-time-field";
import {
  DEFAULT_DUE_TIME,
  dueLabel,
  isDueTime,
} from "@/lib/performance/due-time";
import { StartPeriodDialog } from "../../start-period";

/**
 * A whole appraisal period, from a paragraph.
 *
 * ## What this is for
 *
 * `StartPeriodDialog` creates a period from a name and a date, which is the
 * right shape for somebody who already knows what the period is asking of
 * everybody. Most companies do not: setting a period up means writing company
 * goals, writing the review questions, and choosing what each part is worth,
 * and the honest reason appraisals run late is that nobody wants to start that
 * on a Monday. This is the other door — describe the half in a sentence or two
 * and edit what comes back.
 *
 * The dialog is not replaced and must not be. Somebody who knows their own
 * period should not have to explain it to a model first.
 *
 * ## Nothing is written until the last screen
 *
 * Every step before **Review** holds its state in this component. A wizard
 * abandoned halfway leaves no half-built period, no orphaned goals and no cycle
 * with nothing in it — which is what a create-as-you-go wizard would leave, and
 * what somebody would then have to find and delete.
 *
 * The last screen calls the ordinary endpoints in order: `createCycle`, then
 * `createGoal` per kept goal, then `addKeyResult` for each measure that has a
 * target typed, then `addQuestion` per kept question. There is no
 * "accept draft" endpoint and there must not be one — a suggestion somebody
 * kept and a sentence somebody typed are the same row, and the difference is
 * only who did the typing.
 *
 * ## Targets are the person's, and the API agrees
 *
 * The model is told twice not to invent a target and the prompt says so in as
 * many words. It is not relied on: `CreateKeyResultBody.targetValue` is
 * **required**, so a measure with no figure cannot be created at all. A
 * suggested measure with an empty target box is simply not written, and the
 * review screen says how many were left out rather than dropping them quietly.
 *
 * That is the difference between a rule in a prompt and a rule in a type.
 *
 * ## Steps are chosen by id, never by index
 *
 * `people/new` records why: the step list can change under somebody mid-form,
 * and by index that moves them to whatever happens to sit at 2. Here the
 * questions step is skipped when the draft came back empty, so the list really
 * does change.
 */

type StepId = "describe" | "goals" | "questions" | "review";

const STEPS: readonly StepId[] = ["describe", "goals", "questions", "review"];

const TITLES: Record<StepId, string> = {
  describe: "What is this appraisal about?",
  goals: "What should the company aim for?",
  questions: "What should people be asked?",
  review: "Ready to create it?",
};

const LEADS: Record<StepId, string> = {
  describe: "A sentence or two is enough. You change whatever comes back.",
  goals: "Change anything. A target needs a figure from you.",
  questions: "People answer these about themselves, and so does their manager.",
  review: "Nobody is asked anything until you start it.",
};

/** A goal on screen: what was suggested, as the person has edited it. */
type DraftGoal = {
  id: string;
  title: string;
  detail: string;
  measures: { label: string; unit: string; target: string }[];
};

type DraftQuestion = { id: string; prompt: string };

/**
 * What somebody changed, as a diff over what was drafted.
 *
 * The obvious shape is one `useState` holding the edited list, seeded from the
 * draft when it arrives. That seeding has to happen *somewhere*, and both
 * places are wrong: during render it is a `setState` in the render phase, and
 * in an effect it is the cascading render `lib/store/my-record.ts` was
 * restructured to remove.
 *
 * So the draft stays the source of truth and is derived during render, and this
 * holds only what was typed over it — the same reasoning as
 * `store/employees.ts`'s overrides: *a diff, not a copy*. Nothing has to be
 * seeded, so nothing has to decide when to seed it.
 */
type GoalEdit = {
  title?: string;
  detail?: string;
  /** By position in the drafted measure list. */
  targets?: Record<number, string>;
};

/** The measures a suggestion carried, if it carried any that parse. */
function measuresOf(
  suggestion: ApiSuggestion,
): { label: string; unit: string; target: string }[] {
  const raw = suggestion.fields?.["measures"];
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null) return [];
    const row = entry as Record<string, unknown>;
    const label = typeof row["label"] === "string" ? row["label"].trim() : "";
    if (!label) return [];
    return [
      {
        label,
        unit: typeof row["unit"] === "string" ? row["unit"].trim() : "",
        /* Always empty. Whatever the model may have put here is not read —
           see the header. The person types it or the measure is not created. */
        target: "",
      },
    ];
  });
}

/**
 * What is being written while the assistant works: the two real calls, one after the other, and which
 * of them has come back. It used to count seconds down and tick off things it was "reading", none of
 * which was measured.
 */
function Drafting({ goalsLoading }: { goalsLoading: boolean }) {
  return (
    <ol
      role="status"
      className="divide-y divide-line border-y border-line text-body-md text-ink"
    >
      <li className="flex items-center gap-3 py-3">
        {goalsLoading ? (
          <Spinner size="sm" />
        ) : (
          <Check aria-hidden="true" className="size-4 text-check" />
        )}
        Company objectives
        {!goalsLoading && <span className="sr-only">, written</span>}
      </li>
      <li className="flex items-center gap-3 py-3">
        {goalsLoading ? (
          <span aria-hidden="true" className="size-4" />
        ) : (
          <Spinner size="sm" />
        )}
        <span className={goalsLoading ? "text-muted" : undefined}>
          Questions
        </span>
      </li>
    </ol>
  );
}

/** What the draft was built from, shown on request and never paraphrased. */
function Grounded({ grounding }: { grounding: ApiGrounding }) {
  return (
    <Disclosure title="What this was drafted from" level={3}>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-body-sm text-body-md">
        {grounding.facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
    </Disclosure>
  );
}

export function DraftPeriodWizard() {
  const router = useRouter();
  const toast = useToast();
  const canManage = useCan("MANAGE_SETTINGS");
  const assistant = useAssistantAvailable();
  const goalDraft = usePeriodGoalDraft();
  const questionDraft = usePeriodQuestionDraft();
  const cycles = useCycleMutations();
  const kpis = useKpiMutations();
  const { weights: companyWeights, loading: companyWeightsLoading } =
    useScoringWeights();
  /* Once the company has saved its own structure the server ignores a period's own weights at
     Start, so the editor is not drawn and what was typed in it is not sent. Only a clear "edited"
     does this: still reading, or a server that does not say, leaves it as it was. */
  const weightsApply = useStructureOrigin() !== "edited";

  const [step, setStep] = useState<StepId>("describe");
  const [name, setName] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState(DEFAULT_DUE_TIME);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  /** Closing would throw away a draft, so it asks first. */
  const [leaving, setLeaving] = useState(false);

  /* What was typed over the weights in Settings, or null while it is untouched.
     Derived rather than seeded, for the reason `GoalEdit` gives: the defaults
     arrive after the first render and nothing should have to decide when to
     copy them in. */
  const [weightEdit, setWeightEdit] = useState<WeightText | null>(null);
  const defaultText: WeightText | null = companyWeights
    ? weightsToText(weightSetFromRows(companyWeights.rows))
    : null;
  const weightText = weightEdit ?? defaultText;
  /* Only a set somebody typed here is held to the whole-percent rule. Left
     alone, the period follows the weights in Settings, which there can carry
     two decimals — 33.33 there is not a mistake to block a draft on. */
  const sentWeights = weightsApply ? weightEdit : null;
  const weightsProblem =
    sentWeights === null
      ? null
      : periodWeightsProblem(sentWeights, companyPartsOf(companyWeights));
  const weightsMissing = companyWeights === null && !companyWeightsLoading;

  /* The edits, over the draft. Nothing seeds these — see `GoalEdit`. */
  const [goalEdits, setGoalEdits] = useState<Record<string, GoalEdit>>({});
  const [goalsDropped, setGoalsDropped] = useState<string[]>([]);
  const [questionEdits, setQuestionEdits] = useState<Record<string, string>>(
    {},
  );
  const [questionsDropped, setQuestionsDropped] = useState<string[]>([]);

  const drafting = goalDraft.loading || questionDraft.loading;

  const goalOutcome = goalDraft.outcome;
  const questionOutcome = questionDraft.outcome;

  const goals: DraftGoal[] = useMemo(() => {
    if (!goalOutcome?.available) return [];
    return goalOutcome.suggestions
      .map((suggestion, index) => {
        const id = `g${String(index)}`;
        const edit = goalEdits[id] ?? {};
        return {
          id,
          title: edit.title ?? suggestion.title,
          detail: edit.detail ?? suggestion.detail,
          measures: measuresOf(suggestion).map((measure, at) => ({
            ...measure,
            target: edit.targets?.[at] ?? "",
          })),
        };
      })
      .filter((goal) => !goalsDropped.includes(goal.id));
  }, [goalOutcome, goalEdits, goalsDropped]);

  const questions: DraftQuestion[] = useMemo(() => {
    if (!questionOutcome?.available) return [];
    return questionOutcome.suggestions
      .map((suggestion, index) => {
        const id = `q${String(index)}`;
        return { id, prompt: questionEdits[id] ?? suggestion.title };
      })
      .filter((question) => !questionsDropped.includes(question.id));
  }, [questionOutcome, questionEdits, questionsDropped]);

  const editGoal = (id: string, patch: GoalEdit) =>
    setGoalEdits((rows) => ({ ...rows, [id]: { ...rows[id], ...patch } }));

  const setTarget = (id: string, at: number, value: string) =>
    setGoalEdits((rows) => ({
      ...rows,
      [id]: { ...rows[id], targets: { ...rows[id]?.targets, [at]: value } },
    }));

  /* The form must not render before the answer arrives.
     ---------------------------------------------------
     `useAssistantAvailable`'s own header makes this argument the other way
     round — a Suggest button that appears a moment after the form is worse than
     one that was never there. Here it is the whole screen, so the same mistake
     is louder: the form rendered, then vanished under somebody who might
     already have typed the period's name into it. */
  /**
   * The permission, before anything else on this screen.
   *
   * `/performance/periods` refuses an employee with "Not yours to run". This
   * route had no gate at all, so all six roles rendered it byte for byte.
   *
   * It was harmless only by accident: no assistant is wired here, so every
   * role lands on the same "No assistant is connected" empty state below.
   * Connect one and five of the six get the whole drafting wizard, type a
   * period into it, and meet a 403 from `POST /cycles` at the end. Worth
   * closing before the credential is set rather than after.
   *
   * `MANAGE_SETTINGS` and not the list screen's `canManage || canSeeCompany`:
   * this screen only creates, and creating is what `POST /cycles` needs.
   * Reading across the company is what gets somebody the list.
   */
  if (!canManage) {
    return (
      <>
        <PageHeader
          breadcrumb={[{ href: "/performance", label: "Performance" }]}
          title="New appraisal period"
        />
        <PageBody>
          <EmptyState
            plain
            title="Not yours to run"
            description="Starting an appraisal period is done by whoever runs them. Ask them to open one."
          />
        </PageBody>
      </>
    );
  }

  if (assistant.loading) {
    return (
      <>
        <PageHeader
          breadcrumb={[{ href: "/performance", label: "Performance" }]}
          title="New appraisal period"
        />
        <PageBody className="flex items-center justify-center py-24">
          <Spinner />
          <span className="sr-only">Loading</span>
        </PageBody>
      </>
    );
  }

  /* With no assistant the page is the form by hand, open at once, with one line
     saying why (UAT 23 Nov, L8 / PERF-27). It used to open on a full-page "No
     assistant is connected" with a button to go and find the form elsewhere. */
  if (!assistant.available) {
    return (
      <>
        <PageHeader
          breadcrumb={[{ href: "/performance", label: "Performance" }]}
          title="New appraisal period"
        />
        <PageBody>
          <p className="text-body-sm text-muted">
            No assistant is connected, so the period is set up by hand.
          </p>
        </PageBody>
        <StartPeriodDialog
          open
          onClose={() => router.push("/performance")}
          onCreated={(period) =>
            router.push(
              period.next === "questions"
                ? `/performance/periods/${period.id}/questions`
                : `/performance/periods/${period.id}`,
            )
          }
        />
      </>
    );
  }

  const draft = async () => {
    /* Sequential rather than parallel. Two simultaneous calls against the same
       API key can hit the provider's per-minute rate limit, causing whichever
       fires second to fail with a 429 that `provider.ts` converts into
       "Could not reach the suggestion service". Goals first, then questions:
       the goals answer is what the next step shows, so arriving first is right
       even if questions takes a moment longer. */
    await goalDraft.ask({ text });
    await questionDraft.ask({ text });
    setStep("goals");
  };

  const measuresWithTargets = goals.flatMap((goal) =>
    goal.measures.filter((measure) => measure.target.trim() !== ""),
  );
  const measuresWithout = goals.flatMap((goal) =>
    goal.measures.filter((measure) => measure.target.trim() === ""),
  );

  /**
   * The only screen that writes.
   *
   * Order matters: the cycle first, because a goal names it; then the goals,
   * because a measure hangs off one. A failure part-way leaves what was already
   * created — deliberately, because the alternative is deleting a period
   * somebody may have wanted — and the toast names where it stopped so nobody
   * has to guess whether to start again or carry on from the period screen.
   */
  const create = async () => {
    setSaving(true);
    setFailed(null);
    let cycleId: string | null = null;
    try {
      const cycle = await cycles.createCycle(
        name.trim(),
        dueDate === "" ? undefined : dueDate,
        /* Sent only when they were edited here. Untouched, the period has
           none of its own and follows the weights in Settings until it starts,
           when whatever the company holds then is fixed onto it. */
        {
          ...(sentWeights === null
            ? {}
            : { weights: weightsFromText(sentWeights) }),
          /* Left at the end of the day, the server uses its own default and nothing is sent. */
          ...(dueDate !== "" &&
          isDueTime(dueTime) &&
          dueTime !== DEFAULT_DUE_TIME
            ? { dueTime }
            : {}),
        },
      );
      cycleId = cycle.id;

      for (const goal of goals) {
        const created = await kpis.createGoal({
          title: goal.title.trim(),
          ...(goal.detail.trim() ? { description: goal.detail.trim() } : {}),
          /* A company goal: explicitly ownerless rather than mine. The API
             gates that on EDIT_RECORDS, because everybody can then read it. */
          ownerId: null,
          reviewCycleId: cycle.id,
        });

        for (const measure of goal.measures) {
          const target = measure.target.trim();
          /* No target, no measure. The API would refuse it anyway. */
          if (target === "") continue;
          await kpis.addKeyResult(created.id, {
            label: measure.label.trim(),
            ...(measure.unit.trim() ? { unit: measure.unit.trim() } : {}),
            targetValue: target,
          });
        }
      }

      for (const question of questions) {
        if (question.prompt.trim() === "") continue;
        await cycles.addQuestion(cycle.id, { prompt: question.prompt.trim() });
      }

      router.push(`/performance/periods/${cycle.id}`);
    } catch (caught) {
      const why =
        caught instanceof ApiError
          ? caught.message
          : "Something went wrong. Try again.";
      if (cycleId) {
        /* It exists, so send them to it rather than leaving them on a form whose
           first action would create a second one. */
        toast.push({
          title: "The period was created, but not everything on it was",
          tone: "danger",
          detail: why,
        });
        router.push(`/performance/periods/${cycleId}`);
      } else {
        setFailed(why);
      }
    } finally {
      setSaving(false);
    }
  };

  const leave = () => router.push("/performance");
  const at = STEPS.indexOf(step);
  const drafted = goalOutcome !== null || questionOutcome !== null;
  const whyNot =
    step !== "describe"
      ? null
      : name.trim() === ""
        ? "Give it a name."
        : text.trim().length < 20
          ? "Say a little more about it, a sentence or two."
          : weightsProblem;

  return (
    <>
      <WizardShell
        open
        onClose={() => (drafted ? setLeaving(true) : leave())}
        name="New appraisal period"
        step={at}
        total={STEPS.length}
        title={drafting ? `Drafting ${name.trim()}` : TITLES[step]}
        lead={drafting ? undefined : LEADS[step]}
        onBack={() => setStep(STEPS[at - 1] ?? "describe")}
        onNext={() => {
          if (step === "describe") void draft();
          else if (step === "review") void create();
          else setStep(STEPS[at + 1] ?? "review");
        }}
        canNext={whyNot === null}
        whyNot={whyNot}
        hideNext={drafting}
        busy={saving}
        error={step === "describe" ? goalDraft.error : failed}
        nextLabel={
          step === "describe"
            ? "Draft it"
            : step === "review"
              ? "Create period"
              : "Continue"
        }
      >
        {step === "describe" &&
          (drafting ? (
            <Drafting goalsLoading={goalDraft.loading} />
          ) : (
            <>
              <Field label="Name">
                <Input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="H1 2027 appraisal"
                />
              </Field>
              <Field label="What it is about">
                <Textarea
                  rows={4}
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder="Half-year review for the Lagos sales team. Recurring revenue up, churn down, and I care about response time."
                />
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Due date (optional)">
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(event) => setDueDate(event.target.value)}
                  />
                </Field>
                <DueTimeField
                  label="Due time"
                  value={dueTime}
                  onChange={setDueTime}
                  disabled={dueDate === ""}
                />
              </div>

              {weightsApply && weightText !== null && (
                <div className="border-t border-line pt-6">
                  <PeriodWeights
                    value={weightText}
                    onChange={setWeightEdit}
                    companyDefaults={companyWeights}
                    appraisals={companyWeights?.appraisals}
                    onUseDefaults={() => setWeightEdit(null)}
                  />
                </div>
              )}
              {weightsApply && weightText === null && weightsMissing && (
                <p role="status" className="text-body-sm text-muted">
                  The weights have not loaded.
                </p>
              )}
            </>
          ))}

        {step === "goals" && (
          <>
            {goalOutcome?.available === false ? (
              <p className="text-body-md text-ink">{goalOutcome.reason}</p>
            ) : goals.length === 0 ? (
              <p className="text-body-md text-muted">
                No objectives here. You can add them once the period is created.
              </p>
            ) : (
              <ol className="divide-y divide-line border-y border-line">
                {goals.map((goal, index) => (
                  <li key={goal.id} className="flex items-start gap-2 py-5">
                    <div className="flex min-w-0 flex-1 flex-col gap-4">
                      <Field label={`Objective ${String(index + 1)}`}>
                        <Input
                          value={goal.title}
                          onChange={(event) =>
                            editGoal(goal.id, { title: event.target.value })
                          }
                        />
                      </Field>
                      <Field label="What delivering it looks like">
                        <Textarea
                          rows={2}
                          value={goal.detail}
                          onChange={(event) =>
                            editGoal(goal.id, { detail: event.target.value })
                          }
                        />
                      </Field>
                      {goal.measures.map((measure, place) => (
                        <div
                          key={`${goal.id}-${String(place)}`}
                          className="flex items-center justify-between gap-4 text-body-sm"
                        >
                          <span className="min-w-0 text-ink">
                            {measure.label}
                            {measure.unit && (
                              <span className="text-muted">
                                {" "}
                                ({measure.unit})
                              </span>
                            )}
                          </span>
                          <Input
                            inputMode="decimal"
                            value={measure.target}
                            placeholder="Target"
                            aria-label={`Figure for ${measure.label}`}
                            onChange={(event) =>
                              setTarget(goal.id, place, event.target.value)
                            }
                            className="w-28 shrink-0"
                          />
                        </div>
                      ))}
                    </div>
                    <IconButton
                      label={`Remove objective ${String(index + 1)}`}
                      className="-mr-2 bg-transparent"
                      onClick={() =>
                        setGoalsDropped((ids) => [...ids, goal.id])
                      }
                    >
                      <X aria-hidden="true" className="size-4" />
                    </IconButton>
                  </li>
                ))}
              </ol>
            )}
            {goalOutcome && <Grounded grounding={goalOutcome.groundedIn} />}
          </>
        )}

        {step === "questions" && (
          <>
            {questionDraft.error ? (
              <p role="alert" className="text-body-md text-ink">
                {questionDraft.error}
              </p>
            ) : questionOutcome?.available === false ? (
              <p className="text-body-md text-ink">{questionOutcome.reason}</p>
            ) : null}
            {questions.length === 0 ? (
              <p className="text-body-md text-muted">
                No questions here. You can write them once the period is
                created. It needs at least one to start.
              </p>
            ) : (
              <ol className="flex flex-col gap-5">
                {questions.map((question, index) => (
                  <li key={question.id} className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <Field label={`Question ${String(index + 1)}`}>
                        <Textarea
                          rows={2}
                          value={question.prompt}
                          onChange={(event) =>
                            setQuestionEdits((rows) => ({
                              ...rows,
                              [question.id]: event.target.value,
                            }))
                          }
                        />
                      </Field>
                    </div>
                    <IconButton
                      label={`Remove question ${String(index + 1)}`}
                      className="-mr-2 bg-transparent"
                      onClick={() =>
                        setQuestionsDropped((ids) => [...ids, question.id])
                      }
                    >
                      <X aria-hidden="true" className="size-4" />
                    </IconButton>
                  </li>
                ))}
              </ol>
            )}
            {questionOutcome && (
              <Grounded grounding={questionOutcome.groundedIn} />
            )}
          </>
        )}

        {step === "review" && (
          <>
            <Facts>
              <Fact label="Period">{name.trim()}</Fact>
              <Fact label="Due">
                {dueDate === ""
                  ? "Not set"
                  : (dueLabel({
                      dueDate,
                      dueTime: isDueTime(dueTime) ? dueTime : DEFAULT_DUE_TIME,
                    }) ?? "Not set")}
              </Fact>
              <Fact label="Company objectives">
                {goals.length === 0 ? "None yet" : goals.length}
              </Fact>
              {measuresWithTargets.length > 0 && (
                <Fact label="Targets">{measuresWithTargets.length}</Fact>
              )}
              <Fact label="Questions">
                {questions.length === 0 ? "None yet" : questions.length}
              </Fact>
            </Facts>

            {/* Named rather than dropped. A target that silently did not appear is
                one somebody discovers is missing at the appraisal. */}
            {measuresWithout.length > 0 && (
              <p className="text-body-sm text-body-md">
                Left out until{" "}
                {measuresWithout.length === 1 ? "it has" : "they have"} a
                figure:{" "}
                {measuresWithout.map((measure) => measure.label).join(", ")}.
              </p>
            )}
            {questions.length === 0 && (
              <p className="text-body-sm text-body-md">
                It needs at least one question before it can start.
              </p>
            )}
          </>
        )}
      </WizardShell>

      <ConfirmDialog
        open={leaving}
        onClose={() => setLeaving(false)}
        onConfirm={leave}
        title="Leave this draft?"
        confirmLabel="Leave"
        cancelLabel="Keep going"
        tone="primary"
        body="Nothing has been created, and what you have here will not be kept."
      />
    </>
  );
}
