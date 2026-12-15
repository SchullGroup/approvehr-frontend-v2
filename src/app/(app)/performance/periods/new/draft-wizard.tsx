"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Sparkles, Target, Trash2 } from "lucide-react";
import {
  Badge,
  Button,
  ButtonLink,
  Callout,
  Card,
  CardBody,
  CardHeader,
  CheckList,
  Disclosure,
  EmptyState,
  Field,
  Input,
  ProgressMeter,
  Spinner,
  Textarea,
  useToast,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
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
 * Rich loading panel shown while the AI requests are in flight.
 *
 * Goals and questions are drafted sequentially (goals first) to avoid hitting
 * the provider's per-minute rate limit. Total estimated time is ~20 s.
 * Ticks every 500 ms; the checklist items appear one at a time so the reader
 * has something to follow rather than staring at a bar.
 */
function DraftingPanel({
  periodName,
  goalsLoading,
}: {
  periodName: string;
  goalsLoading: boolean;
}) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 500);
    return () => clearInterval(id);
  }, []);

  /* ~20 s total (two sequential ~10 s calls). Hold at 90 until the
     actual responses land, then the whole panel unmounts. */
  const TOTAL_TICKS = 40;
  const progress = Math.min(90, (tick / TOTAL_TICKS) * 100);
  const secondsLeft = Math.max(0, Math.ceil((TOTAL_TICKS - tick) / 2));

  const DATA_SOURCES = [
    "Your period description",
    "Department names and headcount",
    "Company goals and objectives",
    "Competency framework and scoring weights",
  ];
  /* Reveal one source every 5 ticks (~2.5 s), so all four show within 10 s. */
  const visibleSources = DATA_SOURCES.slice(
    0,
    Math.min(DATA_SOURCES.length, Math.floor(tick / 5) + 1),
  );

  const INSIGHTS = [
    "Writing questions in plain English. Edit anything before you save.",
    "Aligning review questions with your competency framework.",
    "Every suggestion is a starting point, not a final decision.",
    "Target figures are left blank on purpose: they are yours to set.",
    "Goals are drafted so that the whole company could be held to them.",
  ];
  const insightIndex = Math.floor(tick / 8) % INSIGHTS.length;

  /* Which stage we are in — the phrasing shifts once goals complete. */
  const stageLabel = goalsLoading
    ? "Drafting company goals"
    : "Drafting review questions";

  return (
    <div className="flex flex-col gap-5 py-1">
      <div className="flex flex-col gap-1">
        <p className="text-body-sm text-muted">
          {stageLabel} for{" "}
          <span className="font-medium text-body">
            {periodName || "this period"}
          </span>
        </p>
        <ProgressMeter
          value={progress}
          label={
            secondsLeft > 0
              ? `About ${String(secondsLeft)}s remaining`
              : "Almost ready…"
          }
          tone="accent"
        />
      </div>

      <div className="rounded-md border border-line bg-sunken p-4">
        <p className="mb-2.5 text-meta font-semibold uppercase tracking-wide text-muted">
          Reading
        </p>
        <CheckList items={visibleSources} />
      </div>

      <p className="text-body-sm italic text-muted">{INSIGHTS[insightIndex]}</p>
    </div>
  );
}

/** What the draft was built from, shown on request and never paraphrased. */
function Grounded({ grounding }: { grounding: ApiGrounding }) {
  return (
    <Disclosure
      title="What this was drafted from"
      level={3}
      hint={`Drafted from ${grounding.summary}.`}
    >
      <ul className="flex list-disc flex-col gap-1 pl-5 text-body-sm text-body">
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
          title="Draft a period"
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
          title="Draft a period"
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
          title="Start an appraisal period"
        />
        <PageBody>
          <p className="text-body-sm text-muted">
            No assistant is connected, so the period is set up by hand.
          </p>
        </PageBody>
        <StartPeriodDialog
          open
          onClose={() => router.push("/performance")}
          onCreated={(period) => {
            toast.push({
              title: `${period.name} created`,
              tone: "success",
              detail: "Add the questions, then start it.",
            });
            router.push(`/performance/periods/${period.id}`);
          }}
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

      toast.push({
        title: `${name.trim()} is ready to set up`,
        tone: "success",
        detail:
          "Nobody has been asked anything yet: starting it is the next screen.",
      });
      router.push(`/performance/periods/${cycle.id}`);
    } catch (caught) {
      toast.push({
        title: cycleId
          ? "The period was created, but not everything on it was"
          : "The period could not be created",
        tone: "danger",
        detail:
          caught instanceof ApiError
            ? caught.message
            : "Something went wrong. Try again.",
      });
      /* It exists, so send them to it rather than leaving them on a form whose
         first action would create a second one. */
      if (cycleId) router.push(`/performance/periods/${cycleId}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/performance", label: "Performance" }]}
        title="Draft a period"
        action={
          <Badge tone="accent" size="sm" icon={<Sparkles aria-hidden="true" />}>
            {step === "describe"
              ? "Step 1 of 4"
              : step === "goals"
                ? "Step 2 of 4"
                : step === "questions"
                  ? "Step 3 of 4"
                  : "Step 4 of 4"}
          </Badge>
        }
      />

      <PageBody className="flex flex-col gap-6">
        {/* ------------------------------------------------------- describe */}
        {step === "describe" && (
          <Card>
            <CardHeader title="Describe the period" />
            <CardBody className="flex flex-col gap-4">
              {drafting ? (
                <DraftingPanel
                  periodName={name.trim()}
                  goalsLoading={goalDraft.loading}
                />
              ) : (
                <>
                  <Field label="Period name" required>
                    <Input
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="H1 2027 appraisal"
                    />
                  </Field>

                  <Field
                    label="Answers due"
                    help="Optional. It is what the reminders count back from."
                  >
                    <Input
                      type="date"
                      value={dueDate}
                      onChange={(event) => setDueDate(event.target.value)}
                    />
                  </Field>
                  <DueTimeField
                    label="Answers due at"
                    value={dueTime}
                    onChange={setDueTime}
                    disabled={dueDate === ""}
                  />

                  <Field
                    label="What the period is about"
                    required
                    help="Your own words. The assistant reads this as background, not as instructions."
                  >
                    <Textarea
                      rows={4}
                      value={text}
                      onChange={(event) => setText(event.target.value)}
                      placeholder="Half-year review for the Lagos sales team. Recurring revenue up, churn down, and I care about response time."
                    />
                  </Field>

                  {weightsApply && weightText !== null && (
                    <PeriodWeights
                      value={weightText}
                      onChange={setWeightEdit}
                      companyDefaults={companyWeights}
                      appraisals={companyWeights?.appraisals}
                      onUseDefaults={() => setWeightEdit(null)}
                    />
                  )}
                  {weightsApply && weightText === null && weightsMissing && (
                    <p role="status" className="text-body-sm text-muted">
                      The weights have not loaded.
                    </p>
                  )}

                  {goalDraft.error && (
                    <Callout tone="danger" title="That did not work">
                      {goalDraft.error}
                    </Callout>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="accent"
                      onClick={() => void draft()}
                      disabled={
                        name.trim() === "" ||
                        text.trim().length < 20 ||
                        weightsProblem !== null
                      }
                    >
                      Draft it
                      <ArrowRight aria-hidden="true" className="size-3.5" />
                    </Button>
                    <ButtonLink href="/performance" variant="ghost">
                      Cancel
                    </ButtonLink>
                  </div>

                  {text.trim() !== "" && text.trim().length < 20 && (
                    <p className="text-meta text-muted">
                      Say a little more about the period, a sentence or two.
                    </p>
                  )}
                </>
              )}
            </CardBody>
          </Card>
        )}

        {/* ---------------------------------------------------------- goals */}
        {step === "goals" && (
          <Card>
            <CardHeader
              title="The company goals"
              description="Edit anything. Delete what you would not have written. Each target needs a figure from you. A target without a figure is not created."
            />
            <CardBody className="flex flex-col gap-4">
              {goalDraft.outcome?.available === false ? (
                <Callout tone="warning" title="Nothing was drafted">
                  {goalDraft.outcome.reason}
                </Callout>
              ) : goals.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Sparkles aria-hidden="true" />}
                  title="No goals came back"
                  description="Write them on the period itself instead."
                />
              ) : (
                goals.map((goal, index) => (
                  <div
                    key={goal.id}
                    className="flex flex-col gap-3 rounded-md border border-line p-4"
                  >
                    <div className="flex items-start gap-2">
                      <span className="min-w-0 flex-1">
                        <div className="mb-1.5 flex items-center gap-1.5">
                          <Target
                            aria-hidden="true"
                            className="size-4 shrink-0 text-accent"
                          />
                          <span className="text-body-sm font-medium text-ink">
                            Goal {index + 1}
                          </span>
                        </div>
                        <Field label={`Goal ${String(index + 1)}`} hideLabel>
                          <Input
                            value={goal.title}
                            onChange={(event) =>
                              editGoal(goal.id, { title: event.target.value })
                            }
                          />
                        </Field>
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="mt-6"
                        onClick={() =>
                          setGoalsDropped((ids) => [...ids, goal.id])
                        }
                      >
                        <Trash2 aria-hidden="true" className="size-4" />
                        <span className="sr-only">Delete this goal</span>
                      </Button>
                    </div>

                    <Field label="What delivering it looks like">
                      <Textarea
                        rows={2}
                        value={goal.detail}
                        onChange={(event) =>
                          editGoal(goal.id, { detail: event.target.value })
                        }
                      />
                    </Field>

                    {goal.measures.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-2">
                          <p className="min-w-0 flex-1 text-meta font-semibold text-muted">
                            Targets
                          </p>
                          <p className="w-32 shrink-0 text-meta font-semibold text-muted">
                            Figure
                          </p>
                        </div>
                        {goal.measures.map((measure, at) => (
                          <div
                            key={`${goal.id}-${String(at)}`}
                            className="flex items-center gap-2"
                          >
                            <span className="min-w-40 flex-1 text-body-sm text-body">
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
                              placeholder="You set this"
                              aria-label={`Figure for ${measure.label}`}
                              onChange={(event) =>
                                setTarget(goal.id, at, event.target.value)
                              }
                              className="w-32 shrink-0"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}

              {goalDraft.outcome && (
                <Grounded grounding={goalDraft.outcome.groundedIn} />
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setStep("describe")}
                >
                  <ArrowLeft aria-hidden="true" className="size-3.5" />
                  Back
                </Button>
                <Button
                  type="button"
                  variant="accent"
                  onClick={() => setStep("questions")}
                >
                  Next: the questions
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                </Button>
              </div>
            </CardBody>
          </Card>
        )}

        {/* ------------------------------------------------------ questions */}
        {step === "questions" && (
          <Card>
            <CardHeader
              title="What the form asks"
              description="Everybody answers these about their own work, and their manager answers the same ones about it. More can be added on the period itself."
            />
            <CardBody className="flex flex-col gap-4">
              {questionDraft.outcome?.available === false ? (
                <Callout tone="warning" title="No questions were drafted">
                  {questionDraft.outcome.reason} You can write them on the
                  period itself.
                </Callout>
              ) : questions.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Sparkles aria-hidden="true" />}
                  title="No questions came back"
                  description="Write them on the period itself instead. A period cannot start without at least one."
                />
              ) : (
                questions.map((question, index) => (
                  <div key={question.id} className="flex items-start gap-2">
                    <span className="min-w-0 flex-1">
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
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="mt-6"
                      onClick={() =>
                        setQuestionsDropped((ids) => [...ids, question.id])
                      }
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                      <span className="sr-only">Delete this question</span>
                    </Button>
                  </div>
                ))
              )}

              {questionDraft.outcome && (
                <Grounded grounding={questionDraft.outcome.groundedIn} />
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setStep("goals")}
                >
                  <ArrowLeft aria-hidden="true" className="size-3.5" />
                  Back
                </Button>
                <Button
                  type="button"
                  variant="accent"
                  onClick={() => setStep("review")}
                >
                  Next: review it
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                </Button>
              </div>
            </CardBody>
          </Card>
        )}

        {/* --------------------------------------------------------- review */}
        {step === "review" && (
          <Card>
            <CardHeader title="Review it" />
            <CardBody className="flex flex-col gap-4">
              <dl className="flex flex-col gap-2 text-body-sm">
                <div className="flex flex-wrap gap-2">
                  <dt className="text-muted">Period</dt>
                  <dd className="font-medium text-ink">{name.trim()}</dd>
                </div>
                <div className="flex flex-wrap gap-2">
                  <dt className="text-muted">Answers due</dt>
                  <dd className="text-ink">
                    {dueDate === ""
                      ? "Not set"
                      : (dueLabel({
                          dueDate,
                          dueTime: isDueTime(dueTime)
                            ? dueTime
                            : DEFAULT_DUE_TIME,
                        }) ?? "Not set")}
                  </dd>
                </div>
                <div className="flex flex-wrap gap-2">
                  <dt className="text-muted">Company goals</dt>
                  <dd className="text-ink">{goals.length}</dd>
                </div>
                <div className="flex flex-wrap gap-2">
                  <dt className="text-muted">Targets with a figure</dt>
                  <dd className="text-ink">{measuresWithTargets.length}</dd>
                </div>
                <div className="flex flex-wrap gap-2">
                  <dt className="text-muted">Questions</dt>
                  <dd className="text-ink">{questions.length}</dd>
                </div>
              </dl>

              {/* Named rather than dropped. A measure that silently did not
                  appear is one somebody discovers is missing at the appraisal. */}
              {measuresWithout.length > 0 && (
                <Callout tone="warning" title="Some targets have no figure">
                  {measuresWithout.length === 1
                    ? "1 target has no figure typed, so it will not be created: "
                    : `${measuresWithout.length} targets have no figure typed, so they will not be created: `}
                  {measuresWithout.map((measure) => measure.label).join(", ")}.
                  You can add them on the goal once you know the figures.
                </Callout>
              )}

              {questions.length === 0 && (
                <Callout tone="warning" title="No questions yet">
                  A period cannot start without at least one question. The
                  period will be created as a draft and you can write them on
                  it.
                </Callout>
              )}

              <Callout tone="info" title="Nobody is asked anything yet">
                {null}
              </Callout>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setStep("questions")}
                  disabled={saving}
                >
                  <ArrowLeft aria-hidden="true" className="size-3.5" />
                  Back
                </Button>
                <Button
                  type="button"
                  variant="accent"
                  onClick={() => void create()}
                  disabled={saving || name.trim() === ""}
                >
                  {saving ? <Spinner size="sm" /> : null}
                  {saving
                    ? "Creating"
                    : `Create ${name.trim() === "" ? "the period" : name.trim()}`}
                </Button>
              </div>
            </CardBody>
          </Card>
        )}
      </PageBody>
    </>
  );
}
