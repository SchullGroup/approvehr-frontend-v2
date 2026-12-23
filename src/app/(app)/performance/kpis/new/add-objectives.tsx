"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button, Field, Select, SuccessMoment } from "@/components/ui";
import {
  SuggestButton,
  SuggestionPanel,
} from "@/components/performance/suggestions";
import { PageBody, PageHeader } from "@/components/portal/shell";
import type { ApiGoal, ApiObjectiveSubmitted } from "@/lib/api/performance";
import { goesDown } from "@/lib/performance/measure-problems";
import {
  agreesLine,
  BLANK_OBJECTIVE,
  draftIsBlank,
  goalBodyOf,
  hasProblems,
  keyResultBodyOf,
  levelFromWhose,
  needsPeriod,
  sentLine,
  stepProblems,
  type ObjectiveDraft,
  type ObjectiveLevel,
  type StepProblems,
} from "@/lib/performance/objective-wizard";
import { useObjectiveSuggestions } from "@/lib/store/ai";
import { useObjectiveDraft } from "@/lib/store/objective-draft";
import {
  useKpiMutations,
  useObjectiveMutations,
} from "@/lib/store/performance";
import { useSession } from "@/lib/store/session";
import { actionMessage } from "@/lib/use-action";
import { defaultPeriodId, objectiveWhoseChoices } from "../../goal-facts";
import { useCan } from "@/lib/permissions";
import { ObjectiveLine } from "./objective-line";
import { DueField, PeriodField, SupportsField } from "./shared-fields";
import { useObjectiveChoices } from "./use-choices";

/** As many as somebody can read down before they send them. */
const MOST = 50;

/** One line: what was typed, and how much of it is already in the API. */
type Line = {
  key: string;
  draft: ObjectiveDraft;
  goal: ApiGoal | null;
  target: boolean;
  sent: boolean;
  problems: StepProblems;
};

let made = 0;
const blankLine = (draft: Partial<ObjectiveDraft> = {}): Line => ({
  key: `line-${String((made += 1))}`,
  draft: { ...BLANK_OBJECTIVE, ...draft },
  goal: null,
  target: false,
  sent: false,
  problems: {},
});

type Finished = {
  goals: ApiGoal[];
  answers: ApiObjectiveSubmitted[];
  sent: boolean;
};

/**
 * Add objectives: one line each, and what they share asked once below. One
 * objective is one line and one button; ten are ten lines and the same button.
 *
 * What is typed is kept in this browser as it is typed. Sending writes each
 * line in turn, and a line that is already written is not written again when
 * something further down is refused and the button is pressed a second time.
 */
export function AddObjectives({
  parent,
  period: askedPeriod,
  back,
  department: askedDepartment,
}: {
  parent: string | null;
  period: string | null;
  back: string;
  department: string | null;
}) {
  const router = useRouter();
  const { user, actingId } = useSession();
  const mutations = useKpiMutations();
  const objectives = useObjectiveMutations();
  const suggestions = useObjectiveSuggestions();
  const choices = useObjectiveChoices();
  const canSetCompanyWide = useCan("EDIT_RECORDS");
  const { employeeId, people, departments, led, levels, periods } = choices;

  /* ------------------------------------------------------ what was typed -- */

  const draft = useObjectiveDraft(user?.id ?? (actingId || null));
  const [resumed, setResumed] = useState(false);
  const [touched, setTouched] = useState(false);
  const [lines, setLines] = useState<Line[]>(() => [blankLine()]);
  const [shared, setShared] = useState<Partial<ObjectiveDraft>>({
    parentId: parent ?? "",
  });
  if (!touched && draft.kept) {
    const kept = [...(draft.kept.batch ?? []), draft.kept.draft].filter(
      (one) => !draftIsBlank(one),
    );
    setTouched(true);
    if (kept.length > 0) {
      const { level, departmentId, personId, quarter, periodId, parentId } =
        draft.kept.draft;
      setResumed(true);
      setLines(kept.map((one) => blankLine(one)));
      setShared({
        level,
        departmentId,
        personId,
        quarter,
        periodId,
        parentId: parent ?? parentId,
      });
    }
  }

  /* ---------------------------------------------------- what they share -- */

  const whose = objectiveWhoseChoices({
    departments: choices.allDepartments,
    employeeId,
    canSetCompanyWide,
  });
  const start = askedDepartment
    ? ({ level: "department", departmentId: askedDepartment } as const)
    : levelFromWhose(whose.fallback);
  const level: ObjectiveLevel =
    shared.level ??
    (levels.includes(start.level) ? start.level : (levels[0] ?? "person"));
  const departmentId =
    level !== "department"
      ? ""
      : shared.departmentId || start.departmentId || (departments[0]?.id ?? "");
  const personId =
    employeeId === null && (shared.personId ?? "me") === "me"
      ? (led[0]?.id ?? "")
      : (shared.personId ?? "me");
  const quarter =
    shared.quarter || choices.quarters[1] || choices.quarters[0] || "";
  const asked =
    askedPeriod !== null && periods.some((one) => one.id === askedPeriod)
      ? askedPeriod
      : null;
  /* One picked earlier may have stopped taking objectives since. */
  const picked = periods.some((one) => one.id === shared.periodId)
    ? shared.periodId
    : null;
  const reviewCycleId =
    picked ?? (level === "person" ? (asked ?? defaultPeriodId(periods)) : "");
  const parentId = shared.parentId ?? "";
  const context = { reviewCycleId, openPeriods: periods.length };

  const whole = (line: ObjectiveDraft): ObjectiveDraft => ({
    ...line,
    level,
    departmentId,
    personId,
    quarter,
    periodId: reviewCycleId,
    parentId,
    /* Which way a number should go is in the two numbers. */
    countDown: line.target === "NUMBER" && goesDown(line.start, line.value),
  });

  const keep = (next: Line[], common: Partial<ObjectiveDraft> = shared) => {
    const open = next.filter((one) => one.goal === null);
    if (open.every((one) => draftIsBlank(one.draft))) {
      draft.discard();
      return;
    }
    const typed = open.map((one) => ({ ...one.draft, ...common }));
    const last = typed[typed.length - 1] ?? BLANK_OBJECTIVE;
    draft.keep(last, 0, typed.slice(0, -1));
  };

  const share = (patch: Partial<ObjectiveDraft>) => {
    const next = { ...shared, ...patch };
    setTouched(true);
    setShared(next);
    setPeriodProblem(null);
    keep(lines, next);
  };

  /* ---------------------------------------------------------- the lines -- */

  const inputs = useRef(new Map<string, HTMLInputElement>());
  const wantsFocus = useRef<string | null>(null);
  const hold = (key: string) => (node: HTMLInputElement | null) => {
    if (!node) {
      inputs.current.delete(key);
      return;
    }
    inputs.current.set(key, node);
    if (wantsFocus.current === key) {
      wantsFocus.current = null;
      node.focus();
    }
  };
  const [periodProblem, setPeriodProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"send" | "draft" | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);

  const put = (next: Line[]) => {
    setTouched(true);
    setLines(next);
    setError(null);
    keep(next);
  };
  const change = (key: string, patch: Partial<ObjectiveDraft>) =>
    put(
      lines.map((one) =>
        one.key === key
          ? { ...one, draft: { ...one.draft, ...patch }, problems: {} }
          : one,
      ),
    );
  /* After this line, or on to the next one when there is an empty one waiting. */
  const after = (key: string) => {
    const at = lines.findIndex((one) => one.key === key);
    const next = lines[at + 1];
    if (next && next.draft.title.trim() === "" && !next.goal) {
      inputs.current.get(next.key)?.focus();
      return;
    }
    if (lines.length >= MOST) return;
    const fresh = blankLine();
    wantsFocus.current = fresh.key;
    put([...lines.slice(0, at + 1), fresh, ...lines.slice(at + 1)]);
  };
  const paste = (key: string, titles: string[]) => {
    const at = lines.findIndex((one) => one.key === key);
    const line = lines[at];
    if (!line) return;
    const [first = "", ...rest] = titles;
    const added = rest
      .slice(0, Math.max(0, MOST - lines.length))
      .map((title) => blankLine({ title }));
    wantsFocus.current = added[added.length - 1]?.key ?? null;
    put([
      ...lines.slice(0, at),
      { ...line, draft: { ...line.draft, title: first }, problems: {} },
      ...added,
      ...lines.slice(at + 1),
    ]);
  };
  const remove = (key: string) => {
    const at = lines.findIndex((one) => one.key === key);
    const next = lines.filter((one) => one.key !== key);
    const to = next[Math.max(0, at - 1)];
    put(next);
    if (to) inputs.current.get(to.key)?.focus();
  };

  /* ------------------------------------------------------------- sending -- */

  const written = lines.filter(
    (one) => one.goal !== null || !draftIsBlank(one.draft),
  );
  const many = written.length;
  const untargeted = written.filter(
    (one) => one.draft.target !== "NUMBER" && one.draft.target !== "DONE",
  ).length;
  const partly = lines.some((one) => one.goal !== null);

  const finish = async (how: "send" | "draft") => {
    const [first] = lines;
    if (many === 0 && first) {
      setLines([
        {
          ...first,
          problems: stepProblems("aim", whole(first.draft), context),
        },
        ...lines.slice(1),
      ]);
      inputs.current.get(first.key)?.focus();
      return;
    }
    const checked = lines.map((one) => {
      if (one.goal || draftIsBlank(one.draft)) return { ...one, problems: {} };
      const all = whole(one.draft);
      return {
        ...one,
        problems: {
          ...stepProblems("aim", all, context),
          ...(all.target === null ? {} : stepProblems("target", all, context)),
        },
      };
    });
    const filed = stepProblems(
      "period",
      whole(BLANK_OBJECTIVE),
      context,
    ).period;
    setPeriodProblem(filed ?? null);
    const wrong = checked.find((one) => hasProblems(one.problems));
    if (wrong || filed) {
      setLines(checked);
      if (wrong) inputs.current.get(wrong.key)?.focus();
      return;
    }

    setBusy(how);
    setError(null);
    const list = checked.map((one) => ({ ...one }));
    const answers: ApiObjectiveSubmitted[] = [];
    try {
      for (const one of list) {
        if (!one.goal && draftIsBlank(one.draft)) continue;
        const all = whole(one.draft);
        const name = many === 1 ? "The objective" : `"${all.title.trim()}"`;
        if (!one.goal) {
          one.goal = await mutations.createGoal(
            goalBodyOf(all, { reviewCycleId, quarter }),
          );
          setLines([...list]);
          keep(list);
        }
        const body = keyResultBodyOf(all);
        if (body && !one.target) {
          try {
            await mutations.addKeyResult(one.goal.id, body);
            one.target = true;
            setLines([...list]);
          } catch (caught) {
            setError(
              `${name} is saved as a draft, but its target is not: ${actionMessage(caught, "the target")}`,
            );
            return;
          }
        }
        if (how === "send" && !one.sent) {
          try {
            const answer = await objectives.submit(one.goal.id);
            if (answer) answers.push(answer);
            one.sent = true;
            setLines([...list]);
          } catch (caught) {
            setError(
              `${name} is saved as a draft, but not sent: ${actionMessage(caught, "the objective")}`,
            );
            return;
          }
        }
      }
      draft.discard();
      setFinished({
        goals: list.flatMap((one) => (one.goal ? [one.goal] : [])),
        answers,
        sent: how === "send",
      });
    } catch (caught) {
      setError(actionMessage(caught, "the objective"));
    } finally {
      setBusy(null);
    }
  };

  const startAgain = () => {
    draft.discard();
    setLines([blankLine()]);
    setShared({ parentId: parent ?? "" });
    setResumed(false);
    setError(null);
    setPeriodProblem(null);
    setFinished(null);
  };

  if (finished) {
    return (
      <Done
        finished={finished}
        people={people}
        onBack={() => router.push(back)}
        onMore={startAgain}
      />
    );
  }

  const personal = needsPeriod({ level }, periods.length);

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: back, label: "Objectives" }]}
        title="Add objectives"
      />
      <PageBody>
        <form
          noValidate
          className="flex w-full max-w-3xl flex-col gap-9"
          onSubmit={(event) => {
            event.preventDefault();
            void finish("send");
          }}
        >
          <div>
            {resumed && (
              <p className="mb-2 text-body-sm text-muted">
                Carried on from where you left it.{" "}
                <button
                  type="button"
                  className="cursor-pointer font-medium text-accent-text underline-offset-4 hover:underline"
                  onClick={startAgain}
                >
                  Start again
                </button>
              </p>
            )}
            <ul className="flex flex-col gap-5">
              {lines.map((one, index) => (
                <ObjectiveLine
                  key={one.key}
                  ref={hold(one.key)}
                  n={index + 1}
                  line={one.draft}
                  problems={one.problems}
                  saved={one.goal !== null}
                  only={lines.length === 1}
                  example={index === 0}
                  onChange={(patch) => change(one.key, patch)}
                  onEnter={() => after(one.key)}
                  onPasteList={(titles) => paste(one.key, titles)}
                  onRemove={() => remove(one.key)}
                />
              ))}
            </ul>
            {lines.length < MOST && (
              <button
                type="button"
                className="mt-4 inline-flex cursor-pointer items-center gap-1.5 text-body-sm font-medium text-accent-text underline-offset-4 hover:underline"
                onClick={() => after(lines[lines.length - 1]?.key ?? "")}
              >
                <Plus aria-hidden="true" className="size-4" />
                Add another
              </button>
            )}
          </div>

          <section
            aria-label="Where it counts"
            className="border-t border-line pt-6"
          >
            {many > 1 && (
              <h2 className="mb-4 text-body-md font-semibold text-ink">
                For all of them
              </h2>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <WhoseField
                level={level}
                departmentId={departmentId}
                personId={personId}
                choices={choices}
                disabled={partly}
                onChange={share}
              />
              {periods.length > 0 && (
                <PeriodField
                  value={reviewCycleId}
                  periods={periods}
                  required={personal}
                  error={periodProblem ?? undefined}
                  disabled={partly}
                  onChange={(periodId) => share({ periodId })}
                />
              )}
              <DueField
                value={quarter}
                quarters={choices.quarters}
                disabled={partly}
                onChange={(next) => share({ quarter: next })}
              />
              <SupportsField
                value={parentId}
                parents={choices.parents}
                loading={choices.parentsLoading}
                disabled={partly}
                onChange={(id) => share({ parentId: id })}
              />
            </div>
            {parentId && !partly && (
              <div className="mt-4 flex flex-col gap-3">
                <SuggestButton
                  loading={suggestions.loading}
                  label="Suggest objectives under this one"
                  onClick={() => void suggestions.ask({ goalId: parentId })}
                />
                <SuggestionPanel
                  state={suggestions}
                  onDismiss={suggestions.clear}
                  useLabel="Use this"
                  onUse={(suggestion) => {
                    const filled = {
                      title: suggestion.title,
                      description: suggestion.detail || "",
                    };
                    const free = lines.find((one) => draftIsBlank(one.draft));
                    if (free) change(free.key, filled);
                    else put([...lines, blankLine(filled)]);
                  }}
                />
              </div>
            )}
          </section>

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
                {many > 1
                  ? `Send ${String(many)} to be agreed`
                  : "Send to be agreed"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                loading={busy === "draft"}
                disabled={busy !== null || choices.periodsPending}
                onClick={() => void finish("draft")}
              >
                {many > 1 ? "Save as drafts" : "Save as a draft"}
              </Button>
            </div>
            <p className="text-body-sm text-muted">
              {[
                agreesLine({
                  level,
                  ownerId:
                    level !== "person" || personId === "me" ? null : personId,
                  meId: employeeId,
                  people,
                  departments: choices.allDepartments,
                }),
                countsLine({
                  many,
                  untargeted,
                  uncounted:
                    level === "person" &&
                    periods.length === 0 &&
                    !choices.periodsPending,
                }),
              ]
                .filter(Boolean)
                .join(" ")}
            </p>
          </div>
        </form>
      </PageBody>
    </>
  );
}

/** What is still loose about what was typed, in one sentence or none. */
export function countsLine({
  many,
  untargeted,
  uncounted,
}: {
  many: number;
  untargeted: number;
  /** No appraisal takes objectives now, so a person's own counts in none. */
  uncounted: boolean;
}): string {
  const parts: string[] = [];
  if (uncounted) {
    parts.push(
      "No appraisal is taking objectives yet, so this will not count towards a score.",
    );
  }
  if (untargeted > 0) {
    parts.push(
      many === 1
        ? "It has no target yet."
        : untargeted === many
          ? "None has a target yet."
          : `${String(untargeted)} ${untargeted === 1 ? "has" : "have"} no target yet.`,
    );
  }
  return parts.join(" ");
}

/** Mine, the company, a department, or somebody this reader leads: one question. */
function WhoseField({
  level,
  departmentId,
  personId,
  choices,
  disabled,
  onChange,
}: {
  level: ObjectiveLevel;
  departmentId: string;
  personId: string;
  choices: ReturnType<typeof useObjectiveChoices>;
  disabled: boolean;
  onChange: (patch: Partial<ObjectiveDraft>) => void;
}) {
  const { levels, departments, led, employeeId } = choices;
  const value =
    level === "company"
      ? "company"
      : level === "department"
        ? `dept:${departmentId}`
        : personId === "me"
          ? "me"
          : `person:${personId}`;
  if (levels.length === 1 && led.length === 0) return null;
  return (
    <Field label="Whose">
      <Select
        value={value}
        disabled={disabled}
        onChange={(event) => {
          const next = event.target.value;
          if (next === "company") onChange({ level: "company" });
          else if (next.startsWith("dept:"))
            onChange({ level: "department", departmentId: next.slice(5) });
          else
            onChange({
              level: "person",
              personId: next === "me" ? "me" : next.slice("person:".length),
            });
        }}
      >
        {employeeId !== null && <option value="me">Mine</option>}
        {levels.includes("company") && (
          <option value="company">The whole company</option>
        )}
        {departments.length > 0 && (
          <optgroup label="A department">
            {departments.map((one) => (
              <option key={one.id} value={`dept:${one.id}`}>
                {one.name}
              </option>
            ))}
          </optgroup>
        )}
        {led.length > 0 && (
          <optgroup label="A person">
            {led.map((person) => (
              <option key={person.id} value={`person:${person.id}`}>
                {person.fullName} · {person.jobTitle}
              </option>
            ))}
          </optgroup>
        )}
      </Select>
    </Field>
  );
}

function Done({
  finished,
  people,
  onBack,
  onMore,
}: {
  finished: Finished;
  people: readonly { id: string; fullName: string }[];
  onBack: () => void;
  onMore: () => void;
}) {
  const { goals, answers, sent } = finished;
  const [first] = goals;
  const said = sent
    ? sentCopy(goals, answers, people)
    : {
        title:
          goals.length === 1 && first
            ? `"${first.title}" is saved as a draft`
            : `${String(goals.length)} objectives saved as drafts`,
        lead: "Nobody is asked to agree a draft until it is sent.",
      };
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
            <>
              <Button variant="primary" onClick={onBack}>
                Back to objectives
              </Button>
              <Button variant="ghost" onClick={onMore}>
                Add more
              </Button>
            </>
          }
        />
      </div>
    </PageBody>
  );
}

/** Who has it now, by name where the answer said. */
export function sentCopy(
  goals: readonly Pick<ApiGoal, "title">[],
  answers: readonly Pick<ApiObjectiveSubmitted, "sentTo">[],
  people: readonly { id: string; fullName: string }[],
): { title: string; lead: string } {
  const last = answers[answers.length - 1]?.sentTo;
  const sentTo = Array.isArray(last) ? last : undefined;
  const [first] = goals;
  return {
    title:
      goals.length === 1 && first
        ? `"${first.title}" is waiting to be agreed`
        : `${String(goals.length)} objectives sent to be agreed`,
    lead:
      sentTo?.length === 0
        ? "Nobody else was asked to agree it. Anybody who can will find it under To agree."
        : (sentLine(sentTo, people) ?? ""),
  };
}
