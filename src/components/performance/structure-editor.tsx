"use client";

import { useCallback, useMemo, useState } from "react";
import {
  AttentionMark,
  Badge,
  Button,
  Card,
  Disclosure,
  Input,
  Select,
  useToast,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { InfoTooltip } from "@/components/ui/field";
import type {
  ApiStructureBody,
  ApiStructureCheck,
  AppraisalKey,
} from "@/lib/api/performance";
import { weightLabel } from "@/lib/api/performance";
import {
  EMPTY_DRAFT,
  bpFor,
  checkFromWire,
  isDirty,
  rowKey,
  textFor,
  toBody,
  typedProblems,
  typedSumOf,
  weightRows,
  workedFor,
  type AppraisalRow,
  type Draft,
  type RowRef,
  type SectionRow,
  type Said,
  type Structure,
  type StructureCheck,
  type StructureProblem,
  type SubsectionRow,
  type WorkedOutFrom,
  workedKey,
} from "@/lib/performance/structure";
import {
  OTHER_QUESTIONS_NAME,
  OTHER_QUESTIONS_NOTE,
  STRUCTURE_CHECKING,
  STRUCTURE_CHECK_FAILED,
  STRUCTURE_DISCARD_LABEL,
  STRUCTURE_FIX_BOXES,
  STRUCTURE_INTRO,
  STRUCTURE_NOTHING_CHANGED,
  SPLIT_EVENLY_LABEL,
  COLLAPSE_ALL_LABEL,
  EXPAND_ALL_LABEL,
  appraisalSummary,
  STRUCTURE_SAVED_TITLE,
  STRUCTURE_SAVE_LABEL,
  SUBSECTIONS_EQUAL,
  TASKS_NOT_COUNTED,
  TEXT_NEVER_SCORED,
  UNDER_OVERALL_RATING,
  WEIGHT_LABEL,
  WORKED_OUT_LABEL,
  WORKED_OUT_NOTE,
  WORKED_OUT_OPTIONS,
  appraisalDecides,
  asTyped,
  weightName,
  workedOutName,
} from "@/lib/performance/structure-wording";
import {
  NOT_ASKED_HERE,
  sectionKey,
  subsectionKey,
} from "@/lib/performance/department-weights";
import { WEIGHT_STEP, bpToText } from "@/lib/performance/weight-text";
import { splitEvenly } from "@/lib/performance/setup-weights";
import { NEXT_PERIOD } from "@/app/(app)/settings/performance/setting-copy";
import { useDebounced } from "@/lib/use-debounced";
import { useFetched } from "@/lib/use-fetched";
import { actionMessage } from "@/lib/use-action";

/** How long a pause in typing is before the draft is asked about. */
const SETTLE_MS = 450;

/** The columns: a name, where it is worked out from, and its weight. A phone stacks them. */
export const GRID =
  "grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_12rem_8.5rem] sm:items-start";

/**
 * The company's scoring structure on a page: three appraisal weights, each appraisal's sections with
 * weights, **Worked out from** where there is a choice to make, subsections nested under their
 * section (with weights while Weight subsections is on) and an Other questions row.
 *
 * ## One Save, shut until the server says the whole set is valid
 *
 * Weights are checked as a whole, never one row at a time: moving a weight moves a total, so a row
 * on its own is never "wrong". What is typed is held as text over the saved structure (a diff), the
 * draft is asked about once typing settles (the server's dry run), and **Save opens only on an
 * answer to the draft as it now stands**. An answer for an earlier draft is not an answer: between a
 * keystroke and the timer firing the old answer is still in hand, so it is compared with the live
 * draft, not the settled one (`lib/use-debounced.ts` says why). A warning does not shut Save; only a
 * blocker does, and the server says which is which.
 *
 * ## Where a sentence is shown
 *
 * The server's sentence is shown **verbatim**, in plain words under the row it is about when it names
 * one, and beside Save when it names none. Nothing here writes a rule of its own. The one local check
 * is that a box holds a number, because a box that does not cannot be sent.
 *
 * ## A reader who may not change it
 *
 * Sees the values as text, not greyed boxes, with one line saying why they cannot be changed.
 */
export function StructureEditor({
  structure,
  editable,
  readOnlyReason,
  checkBody,
  saveBody,
  quietWhenSaved = false,
  unavailable = NOTHING_UNAVAILABLE,
  workedLocked = false,
  allowUnchanged = false,
  savedTitle = STRUCTURE_SAVED_TITLE,
}: {
  structure: Structure;
  /** The server's say (`MANAGE_SETTINGS`) and a live server. */
  editable: boolean;
  readOnlyReason: string;
  /** The server's dry run over a whole set. */
  checkBody: (
    body: ApiStructureBody,
    signal: AbortSignal,
  ) => Promise<ApiStructureCheck>;
  /** Saves a whole set. Throws the server's refusal. What it answers is not read. */
  saveBody: (body: ApiStructureBody) => Promise<unknown>;
  /**
   * The saved structure's warnings are left to a card below that says them already (what counts
   * towards the score), so the same sentence is not said twice on one page. A **draft's** warnings are
   * still said here, because they speak about what has been typed and the card cannot, and a blocker is
   * always said here, beside the row it shuts Save for.
   */
  quietWhenSaved?: boolean;
  /**
   * **A department's weights only.** The rows the department is never asked, by `sectionKey` and
   * `subsectionKey`, each with the server's sentence. While editing such a row has no weight box (it
   * cannot carry one, and the set sent leaves it out); read only it is drawn as it is, greyed, with the
   * sentence under it.
   */
  unavailable?: ReadonlyMap<string, string>;
  /** **A department's weights only.** What a row is worked out from is the company's: shown, not chosen. */
  workedLocked?: boolean;
  /**
   * **A department's weights only.** The set may be checked and saved as it stands, with nothing
   * typed: starting a department's own set from what it is scored on is an explicit choice, even when
   * the set equals the company's.
   */
  allowUnchanged?: boolean;
  /** The title of the toast after the set is saved. */
  savedTitle?: string;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /* What the person opened or closed, by appraisal. Absent means nobody said: it follows the weight. */
  const [folded, setFolded] = useState<Partial<Record<AppraisalKey, boolean>>>(
    {},
  );

  const dirty = isDirty(draft);
  const badBoxes = useMemo(
    () => typedProblems(structure, draft),
    [structure, draft],
  );
  const body = useMemo(() => toBody(structure, draft), [structure, draft]);
  const live = JSON.stringify(body);
  const settled = useDebounced(live, SETTLE_MS);
  const askable = editable && (dirty || allowUnchanged) && badBoxes.size === 0;

  const load = useCallback(
    async (signal: AbortSignal): Promise<StructureCheck> =>
      checkFromWire(
        structure,
        await checkBody(JSON.parse(settled) as ApiStructureBody, signal),
      ),
    [structure, checkBody, settled],
  );
  const checked = useFetched<StructureCheck>(
    `structure-check|${settled}`,
    askable && settled === live,
    load,
  );
  /* An answer is current only for the draft it was asked about. */
  const answer = settled === live ? checked.data : null;
  const checking = askable && answer === null && checked.error === null;

  /* What is said, and about which row: the check of the draft while there is one, otherwise the
     check of what is saved. A set that may be saved as it stands (`allowUnchanged`) is a draft even
     with nothing typed, so it says what the server's check said of it: Save is shut by that answer,
     and a shut Save with nothing beside it is the one thing this screen must never show. */
  const drafting = dirty || allowUnchanged;
  const said = useMemo<StructureProblem[]>(
    () =>
      drafting
        ? (answer?.problems ?? [])
        : quietWhenSaved
          ? structure.problems.filter((one) => one.severity === "BLOCKER")
          : structure.problems,
    [drafting, answer, structure.problems, quietWhenSaved],
  );
  const byRow = useMemo(() => {
    const map = new Map<string, StructureProblem[]>();
    for (const problem of said)
      for (const ref of problem.refs) {
        const key = rowKey(ref);
        map.set(key, [...(map.get(key) ?? []), problem]);
      }
    return map;
  }, [said]);
  const loose = said.filter((problem) => problem.refs.length === 0);

  const notesByRow = useMemo(() => {
    const map = new Map<string, Said[]>();
    for (const note of structure.notes)
      for (const ref of note.refs) {
        const key = rowKey(ref);
        map.set(key, [...(map.get(key) ?? []), note]);
      }
    return map;
  }, [structure.notes]);
  const looseNotes = structure.notes.filter((note) => note.refs.length === 0);

  const canSave = askable && answer?.ok === true && !saving;

  const typeWeight = (ref: RowRef, savedBp: number, text: string) => {
    setSaveError(null);
    const key = rowKey(ref);
    const next = { ...draft.text };
    if (text === bpToText(savedBp)) delete next[key];
    else next[key] = text;
    setDraft({ ...draft, text: next });
  };
  const setMany = (
    entries: { ref: RowRef; savedBp: number; text: string }[],
  ) => {
    setSaveError(null);
    const next = { ...draft.text };
    for (const entry of entries) {
      const key = rowKey(entry.ref);
      if (entry.text === bpToText(entry.savedBp)) delete next[key];
      else next[key] = entry.text;
    }
    setDraft({ ...draft, text: next });
  };
  const chooseWorked = (
    ref: RowRef,
    saved: WorkedOutFrom,
    value: WorkedOutFrom,
  ) => {
    const key = workedKey(ref);
    if (key === null) return;
    setSaveError(null);
    const next = { ...draft.worked };
    if (value === saved) delete next[key];
    else next[key] = value;
    setDraft({ ...draft, worked: next });
  };

  const onSave = async () => {
    if (!canSave) return;
    setSaving(true);
    setSaveError(null);
    try {
      await saveBody(body);
      toast.push({
        tone: "success",
        title: savedTitle,
        detail: NEXT_PERIOD,
      });
      setDraft(EMPTY_DRAFT);
    } catch (caught) {
      setSaveError(actionMessage(caught, "the weights"));
    } finally {
      setSaving(false);
    }
  };

  const topSum = typedSumOf(
    draft,
    weightRows(structure).filter((row) => row.ref.kind === "appraisal"),
  );

  /* What sits beside Save, in the order a person needs it. */
  const status = !editable
    ? null
    : !dirty && !allowUnchanged
      ? STRUCTURE_NOTHING_CHANGED
      : badBoxes.size > 0
        ? STRUCTURE_FIX_BOXES
        : checking
          ? STRUCTURE_CHECKING
          : checked.error !== null && answer === null
            ? STRUCTURE_CHECK_FAILED
            : null;

  const subsectionsShown = structure.useSubsections;
  const weighted = structure.useSubsections && structure.weightSubsections;
  const anySubsections = structure.appraisals.some((appraisal) =>
    appraisal.sections.some((section) => section.subsections.length > 0),
  );

  const ctx: Ctx = {
    draft,
    editable,
    weighted,
    subsectionsShown,
    byRow,
    notesByRow,
    badBoxes,
    typeWeight,
    setMany,
    chooseWorked,
    unavailable,
    workedLocked,
  };

  const views = structure.appraisals.map((appraisal) => ({
    appraisal,
    ...appraisalState(appraisal, ctx, folded[appraisal.appraisal]),
  }));
  const foldable = views.filter((view) => view.hasInside);
  const allOpen = foldable.every((view) => view.open);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-col gap-3 px-4 py-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="flex items-center gap-2">
              <span className="text-meta text-muted">Total</span>
              <Badge
                tone={topSum === 10_000 ? "neutral" : "warning"}
                size="md"
                dot
              >
                {topSum === null ? "—" : weightLabel(topSum)}
              </Badge>
              {looseNotes.map((note) => (
                <AttentionMark key={note.sentence} text={note.sentence} />
              ))}
            </span>
            <p className="min-w-0 flex-1 basis-64 text-body-sm text-muted">
              {STRUCTURE_INTRO}
            </p>
          </div>
          <SplitBar views={views} total={topSum} />
        </div>
        {!editable && (
          <p className="border-t border-line px-4 py-3 text-body-sm text-muted">
            {readOnlyReason}
          </p>
        )}
        {subsectionsShown && !weighted && anySubsections && (
          <p className="border-t border-line px-4 py-3 text-body-sm text-muted">
            {SUBSECTIONS_EQUAL}
          </p>
        )}
      </Card>

      <div className="flex flex-col gap-3">
        {/* Once, above everything they head. A phone has no such headings and labels each control.
            The side border is transparent so the columns line up with the cards below. */}
        <div
          className={cn(GRID, "items-center border-x border-transparent px-4")}
        >
          <div>
            {foldable.length > 1 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  setFolded(
                    Object.fromEntries(
                      foldable.map((view) => [
                        view.appraisal.appraisal,
                        !allOpen,
                      ]),
                    ),
                  )
                }
              >
                {allOpen ? COLLAPSE_ALL_LABEL : EXPAND_ALL_LABEL}
              </Button>
            )}
          </div>
          <Columns />
        </div>

        {views.map((view, index) => (
          <AppraisalBlock
            key={view.appraisal.appraisal}
            view={view}
            tone={SEGMENT_TONES[index % SEGMENT_TONES.length]!}
            onToggle={() =>
              setFolded({
                ...folded,
                [view.appraisal.appraisal]: !view.open,
              })
            }
            ctx={ctx}
          />
        ))}
      </div>

      {(editable || loose.length > 0) && (
        /* Stays in sight while the weights scroll, so Save is never a hunt. */
        <Card className="sticky bottom-3 z-10 shadow-md">
          <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 px-4 py-3">
            <div className="mr-auto flex max-h-[30dvh] min-w-0 flex-col gap-1 overflow-y-auto">
              {status && (
                <p role="status" className="text-body-sm text-muted">
                  {status}
                </p>
              )}
              {loose.map((problem) => (
                <Sentence key={problem.sentence} problem={problem} />
              ))}
              {saveError && (
                <p role="alert" className="text-body-sm text-danger-text">
                  {saveError}
                </p>
              )}
            </div>
            {editable && (
              <>
                <Button
                  variant="secondary"
                  disabled={!dirty || saving}
                  onClick={() => {
                    setDraft(EMPTY_DRAFT);
                    setSaveError(null);
                  }}
                >
                  {STRUCTURE_DISCARD_LABEL}
                </Button>
                <Button
                  variant="accent"
                  loading={saving}
                  disabled={!canSave}
                  onClick={() => void onSave()}
                >
                  {STRUCTURE_SAVE_LABEL}
                </Button>
              </>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}

/** One colour per appraisal, in the order the server lists them: the bar and the card's dot. */
const SEGMENT_TONES = ["bg-accent", "bg-success", "bg-warning"] as const;

type AppraisalView = ReturnType<typeof appraisalState> & {
  appraisal: AppraisalRow;
};

/**
 * Whether an appraisal's card is open, and why. It follows the weight until the person opens or
 * closes it (a part that counts is open, one that does not is folded away), and it is **held open**
 * while anything inside it has a server sentence or a box that is not a weight: a closed card must
 * never hide what is wrong. The saved weight counts too, so clearing a box to retype it does not
 * shut the card under the person.
 */
function appraisalState(
  appraisal: AppraisalRow,
  ctx: Ctx,
  chosen: boolean | undefined,
) {
  const ref: RowRef = { kind: "appraisal", appraisal: appraisal.appraisal };
  const typedBp = bpFor(ctx.draft, ref, appraisal.weightBp);
  const inner: RowRef[] = [
    ...(appraisal.split
      ? ([{ kind: "objectives" }, { kind: "tasks" }] as RowRef[])
      : []),
    ...appraisal.sections.flatMap((section): RowRef[] => [
      { kind: "section", appraisal: appraisal.appraisal, id: section.id },
      { kind: "other", appraisal: appraisal.appraisal, id: section.id },
      ...section.subsections.map((sub): RowRef => ({
        kind: "subsection",
        appraisal: appraisal.appraisal,
        id: sub.id,
        parent: section.id,
      })),
    ]),
  ];
  const wrong = inner.some(
    (one) => ctx.byRow.has(rowKey(one)) || ctx.badBoxes.has(rowKey(one)),
  );
  const hasInside = appraisal.split !== null || appraisal.sections.length > 0;
  return {
    typedBp,
    hasInside,
    open: wrong || (chosen ?? (appraisal.weightBp > 0 || typedBp > 0)),
  };
}

/** The three weights as one bar. Decoration: the numbers are in the boxes below, in words. */
function SplitBar({
  views,
  total,
}: {
  views: AppraisalView[];
  total: number | null;
}) {
  /* Over 100% the bar still fits, each part in proportion. */
  const whole = Math.max(total ?? 0, 10_000);
  return (
    <div
      aria-hidden="true"
      className="flex h-2 w-full overflow-hidden rounded-full bg-sunken"
    >
      {views.map((view, index) => (
        <span
          key={view.appraisal.appraisal}
          className={cn(
            "h-full border-r border-surface transition-[width] duration-300 last:border-r-0",
            SEGMENT_TONES[index % SEGMENT_TONES.length],
          )}
          style={{ width: `${String((view.typedBp / whole) * 100)}%` }}
        />
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

export type Ctx = {
  draft: Draft;
  editable: boolean;
  weighted: boolean;
  subsectionsShown: boolean;
  byRow: Map<string, StructureProblem[]>;
  notesByRow: Map<string, Said[]>;
  badBoxes: Map<string, string>;
  typeWeight: (ref: RowRef, savedBp: number, text: string) => void;
  /** Several boxes at once (Split evenly), as one change to the draft. */
  setMany: (entries: { ref: RowRef; savedBp: number; text: string }[]) => void;
  chooseWorked: (
    ref: RowRef,
    saved: WorkedOutFrom,
    value: WorkedOutFrom,
  ) => void;
  /** A department's: the rows it is never asked, with the server's sentence. Empty for the company. */
  unavailable: ReadonlyMap<string, string>;
  /** A department's: what a row is worked out from is the company's, so it is text and not a picker. */
  workedLocked: boolean;
};

/** The company's own editor has no row it is never asked. */
const NOTHING_UNAVAILABLE: ReadonlyMap<string, string> = new Map();

/** One server sentence, in plain words: red for a blocker, amber for a warning. Never a box. */
export function Sentence({ problem }: { problem: StructureProblem }) {
  return (
    <p
      role="status"
      className={
        "text-body-sm " +
        (problem.severity === "BLOCKER"
          ? "text-danger-text"
          : "text-warning-text")
      }
    >
      {problem.sentence}
    </p>
  );
}

/** The conversion's marks beside a row's name: the server's sentence, behind a small ochre icon. */
function Marks({ ctx, refs }: { ctx: Ctx; refs: RowRef[] }) {
  const notes = refs.flatMap((ref) => ctx.notesByRow.get(rowKey(ref)) ?? []);
  return (
    <>
      {notes.map((note) => (
        <AttentionMark key={note.sentence} text={note.sentence} />
      ))}
    </>
  );
}

/** What the server said about this row, under it. */
export function RowSentences({ ctx, refs }: { ctx: Ctx; refs: RowRef[] }) {
  const seen = new Set<string>();
  const problems = refs
    .flatMap((ref) => ctx.byRow.get(rowKey(ref)) ?? [])
    .filter((problem) => {
      if (seen.has(problem.sentence)) return false;
      seen.add(problem.sentence);
      return true;
    });
  if (problems.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      {problems.map((problem) => (
        <Sentence key={problem.sentence} problem={problem} />
      ))}
    </div>
  );
}

function AppraisalBlock({
  view,
  tone,
  onToggle,
  ctx,
}: {
  view: AppraisalView;
  tone: string;
  onToggle: () => void;
  ctx: Ctx;
}) {
  const { appraisal, open, hasInside, typedBp } = view;
  const ref: RowRef = { kind: "appraisal", appraisal: appraisal.appraisal };
  const sectionRows = appraisal.sections.map((section) => ({
    ref: {
      kind: "section",
      appraisal: appraisal.appraisal,
      id: section.id,
    } as RowRef,
    bp: section.weightBp,
  }));
  const sectionSum = typedSumOf(ctx.draft, sectionRows);
  const splitRows = appraisal.split
    ? [
        {
          ref: { kind: "objectives" } as RowRef,
          bp: appraisal.split.objectivesBp,
        },
        ...(appraisal.split.tasksAvailable
          ? [{ ref: { kind: "tasks" } as RowRef, bp: appraisal.split.tasksBp }]
          : []),
      ]
    : [];
  const splitSum = typedSumOf(ctx.draft, splitRows);
  const choice = appraisal.options.length > 1;
  const counts = typedBp > 0;
  const insideSum = appraisal.split ? splitSum : sectionSum;
  /* Said in amber only where the part counts: the weights inside an uncounted one decide nothing. */
  const off100 = counts && insideSum !== null && insideSum !== 10_000;
  const summary = appraisalSummary({
    results: appraisal.split !== null,
    sections: appraisal.sections.length,
    counts,
    sumBp: insideSum,
  });
  const name = (
    <span className="flex items-center gap-2 text-body-md font-semibold text-ink">
      <span aria-hidden="true" className={cn("size-2.5 rounded-full", tone)} />
      {appraisal.label}
    </span>
  );
  const controls = (
    <>
      <div>
        {choice && (
          <WorkedOutBox
            ctx={ctx}
            rowRef={ref}
            name={appraisal.label}
            saved={appraisal.workedOutFrom}
            options={appraisal.options}
          />
        )}
      </div>
      <WeightBox
        ctx={ctx}
        rowRef={ref}
        name={appraisal.label}
        under={null}
        savedBp={appraisal.weightBp}
      />
    </>
  );
  const about = (
    <div
      className={cn(
        "flex flex-col gap-1 bg-sunken px-4 pb-3",
        !(open && hasInside) && "rounded-b-lg",
      )}
    >
      <p className="flex items-center gap-2 pl-[1.75rem]">
        {summary !== null && (
          <span
            className={cn(
              "tabular text-meta",
              off100 ? "text-warning-text" : "text-muted",
            )}
          >
            {summary}
          </span>
        )}
        <Marks ctx={ctx} refs={[ref]} />
      </p>
      <RowSentences ctx={ctx} refs={[ref]} />
    </div>
  );
  const headerClass = cn(
    GRID,
    "rounded-t-lg bg-sunken px-4 pt-2 sm:items-center",
  );

  return (
    <section aria-label={appraisal.label}>
      {!hasInside ? (
        <div className="rounded-lg border border-line bg-surface">
          <div className={headerClass}>
            <h3 className="py-2 pl-[1.75rem]">{name}</h3>
            {controls}
          </div>
          {about}
        </div>
      ) : (
        <Disclosure
          level={3}
          chevron="start"
          region={false}
          keepMounted
          open={open}
          onToggle={onToggle}
          title={name}
          aside={controls}
          below={about}
          className="bg-surface"
          headerClassName={headerClass}
          buttonClassName="items-center px-0 py-2 hover:bg-transparent"
          panelClassName="p-0"
        >
          {appraisal.split && (
            <div className="flex flex-col gap-3 px-4 py-3">
              <SplitRow
                ctx={ctx}
                label="Objectives"
                rowRef={{ kind: "objectives" }}
                savedBp={appraisal.split.objectivesBp}
              />
              {appraisal.split.tasksAvailable ? (
                <SplitRow
                  ctx={ctx}
                  label="Tasks done"
                  rowRef={{ kind: "tasks" }}
                  savedBp={appraisal.split.tasksBp}
                />
              ) : (
                <p className="text-body-sm text-muted sm:pl-[1.75rem]">
                  {TASKS_NOT_COUNTED}
                </p>
              )}
            </div>
          )}

          {appraisal.sections.length > 0 && (
            <ul className="divide-y divide-line">
              {appraisal.sections.map((section) => (
                <SectionItem
                  key={section.id}
                  appraisal={appraisal}
                  section={section}
                  ctx={ctx}
                />
              ))}
            </ul>
          )}
        </Disclosure>
      )}
    </section>
  );
}

/** The column headings, once, above the first appraisal. A phone labels each control instead. */
function Columns() {
  return (
    <>
      <span className="hidden items-center gap-1.5 text-meta text-muted sm:flex">
        {WORKED_OUT_LABEL}
        <InfoTooltip label="About worked out from" text={WORKED_OUT_NOTE} />
      </span>
      <span aria-hidden="true" className="hidden text-meta text-muted sm:block">
        {WEIGHT_LABEL}
      </span>
    </>
  );
}

function SectionItem({
  appraisal,
  section,
  ctx,
}: {
  appraisal: AppraisalRow;
  section: SectionRow;
  ctx: Ctx;
}) {
  const ref: RowRef = {
    kind: "section",
    appraisal: appraisal.appraisal,
    id: section.id,
  };
  /* A department that is never asked this section: its sentence is the server's. While a set is being
     written there is no box for it, because it cannot carry a weight there. */
  const never = ctx.unavailable.get(sectionKey(section.id)) ?? null;
  const out = never !== null && ctx.editable;
  const inside = ctx.subsectionsShown && section.subsections.length > 0 && !out;
  /* One source per level. A section worked out from its own overall rating scores nothing under it:
     what is under it is still asked and read, and its controls are greyed with the reason. An
     appraisal worked out from its overall rating does the same to the section's own choice. */
  const worked = workedFor(ctx.draft, ref, section.workedOutFrom);
  const choice = section.options.length > 1;
  const heldByAppraisal =
    workedFor(
      ctx.draft,
      { kind: "appraisal", appraisal: appraisal.appraisal },
      appraisal.workedOutFrom,
    ) === "OVERALL_RATING";
  const ownRating = worked === "OVERALL_RATING";
  const locked = ownRating;
  const insideRows = ctx.weighted
    ? section.subsections
        .filter((sub) => sub.kind !== "TEXT")
        .map((sub) => ({
          ref: {
            kind: "subsection",
            appraisal: appraisal.appraisal,
            id: sub.id,
            parent: section.id,
          } as RowRef,
          bp: sub.weightBp,
        }))
    : [];
  const otherRef: RowRef = {
    kind: "other",
    appraisal: appraisal.appraisal,
    id: section.id,
  };
  /* The subsections and the other questions together are what adds up to 100% inside a section. */
  const insideSum = ctx.weighted
    ? typedSumOf(ctx.draft, [
        ...insideRows,
        { ref: otherRef, bp: section.otherBp },
      ])
    : null;
  /* Whole percents, the remainder to the first: what "Split evenly" puts in the boxes. An answer in
     words is never scored, so it takes no share. */
  const scoredSubs = section.subsections.filter((sub) => sub.kind !== "TEXT");
  const shares = splitEvenly(scoredSubs.map((sub) => sub.id));
  const subRefs: RowRef[] = section.subsections.map((sub) => ({
    kind: "subsection",
    appraisal: appraisal.appraisal,
    id: sub.id,
    parent: section.id,
  }));
  /* A closed list must never hide what is wrong. While the server has something to say about one of
     its subsections the list is held open, so the sentence is under the row it is about; the person
     can close it again once it is put right. With the subsections not shown at all (Use subsections
     is off) the same sentence is said under the section instead. */
  const problemInside =
    inside && subRefs.some((one) => ctx.byRow.has(rowKey(one)));
  /* Null until the person opens or closes it: then it follows what is normal, which changes with the
     Weight subsections switch (weighted, the boxes are the point, so it is open). */
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = (chosen ?? ctx.weighted) || problemInside;

  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className={GRID}>
        <p
          className={
            "flex min-w-0 flex-wrap items-center gap-2 text-body-sm font-medium sm:min-h-10 sm:pl-[1.75rem] " +
            (never !== null ? "text-muted" : "text-ink")
          }
        >
          {section.name}
          {section.managersOnly && (
            <Badge tone="neutral" size="sm">
              Managers only
            </Badge>
          )}
          <Marks ctx={ctx} refs={[ref]} />
        </p>
        <div>
          {choice ? (
            <WorkedOutBox
              ctx={ctx}
              rowRef={ref}
              name={section.name}
              saved={section.workedOutFrom}
              options={section.options}
              disabled={heldByAppraisal}
            />
          ) : (
            inside && <p className="text-body-sm text-muted">Its subsections</p>
          )}
        </div>
        {out ? (
          <p className="text-body-sm text-muted">{NOT_ASKED_HERE}</p>
        ) : (
          <WeightBox
            ctx={ctx}
            rowRef={ref}
            name={section.name}
            under={appraisal.label}
            savedBp={section.weightBp}
          />
        )}
      </div>
      {never !== null && <p className="text-body-sm text-muted">{never}</p>}
      {/* Why a control is greyed, in words beside it: the higher level first, since it decides. */}
      {choice && heldByAppraisal && (
        <p className="text-meta text-muted">
          {appraisalDecides(appraisal.label)}
        </p>
      )}
      {ownRating && !(choice && heldByAppraisal) && (
        <p className="text-meta text-muted">{UNDER_OVERALL_RATING}</p>
      )}
      <RowSentences ctx={ctx} refs={inside ? [ref] : [ref, ...subRefs]} />
      {inside && (
        <Disclosure
          dense
          level={4}
          open={open}
          onToggle={() => setChosen(!open)}
          keepMounted
          title={`Inside ${section.name}`}
          meta={
            <span className="tabular text-body-sm font-normal text-muted">
              {section.subsections.length === 1
                ? "1 subsection"
                : `${String(section.subsections.length)} subsections`}
              {asTyped(insideSum) ? ` · ${asTyped(insideSum)}` : ""}
            </span>
          }
        >
          <ul className="flex flex-col gap-3 pt-3">
            {ctx.weighted &&
              ctx.editable &&
              !locked &&
              scoredSubs.length > 0 && (
                <li className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Split evenly, inside ${section.name} under ${appraisal.label}`}
                    onClick={() =>
                      ctx.setMany([
                        ...scoredSubs.map((sub) => ({
                          ref: {
                            kind: "subsection",
                            appraisal: appraisal.appraisal,
                            id: sub.id,
                            parent: section.id,
                          } as RowRef,
                          savedBp: sub.weightBp,
                          text: String(shares[sub.id] ?? 0),
                        })),
                        /* The subsections share the whole of it, so the other questions take none:
                         left at what was typed, the section would add up to more than 100%. */
                        { ref: otherRef, savedBp: section.otherBp, text: "0" },
                      ])
                    }
                  >
                    {SPLIT_EVENLY_LABEL}
                  </Button>
                </li>
              )}
            {section.subsections.map((sub) => (
              <SubsectionItem
                key={sub.id}
                appraisal={appraisal}
                section={section}
                sub={sub}
                ctx={ctx}
                locked={locked}
              />
            ))}
            <li className={GRID}>
              <p className="flex items-center gap-1.5 text-body-sm text-ink">
                {OTHER_QUESTIONS_NAME}
                <InfoTooltip
                  label="About other questions"
                  text={OTHER_QUESTIONS_NOTE}
                />
              </p>
              <span />
              {/* A weight only while subsections are weighted. With that off the server ignores it
                  and keeps it, so a figure here would claim something that is not so. */}
              {ctx.weighted ? (
                <WeightBox
                  ctx={ctx}
                  rowRef={otherRef}
                  name={`${OTHER_QUESTIONS_NAME} in ${section.name}`}
                  under={appraisal.label}
                  savedBp={section.otherBp}
                  disabled={locked}
                />
              ) : (
                <span />
              )}
            </li>
          </ul>
        </Disclosure>
      )}
    </li>
  );
}

function SubsectionItem({
  appraisal,
  section,
  sub,
  ctx,
  locked = false,
}: {
  appraisal: AppraisalRow;
  section: SectionRow;
  sub: SubsectionRow;
  ctx: Ctx;
  /** The section is worked out from its overall rating, so nothing under it is scored. */
  locked?: boolean;
}) {
  const ref: RowRef = {
    kind: "subsection",
    appraisal: appraisal.appraisal,
    id: sub.id,
    parent: section.id,
  };
  const never = sub.kind === "TEXT";
  /* A department that is never asked this subsection: the server's sentence, and while a set is being
     written no box, because it cannot carry a weight there. */
  const sentence = ctx.unavailable.get(subsectionKey(sub.id)) ?? null;
  const out = sentence !== null && ctx.editable;
  return (
    <li className="flex flex-col gap-1">
      <div className={GRID}>
        <p
          className={
            "flex min-w-0 flex-wrap items-center gap-2 text-body-sm " +
            (sentence !== null ? "text-muted" : "text-ink")
          }
        >
          {sub.name}
          <Marks ctx={ctx} refs={[ref]} />
        </p>
        {out ? (
          <p className="text-body-sm text-muted sm:col-span-2">
            {NOT_ASKED_HERE}
          </p>
        ) : never ? (
          <p className="text-body-sm text-muted sm:col-span-2">
            {TEXT_NEVER_SCORED}
          </p>
        ) : (
          <>
            <WorkedOutBox
              ctx={ctx}
              rowRef={ref}
              name={sub.name}
              saved={sub.workedOutFrom}
              options={WORKED_OUT_OPTIONS.map((option) => option.value)}
              disabled={locked}
            />
            {ctx.weighted ? (
              <WeightBox
                ctx={ctx}
                rowRef={ref}
                name={sub.name}
                under={appraisal.label}
                savedBp={sub.weightBp}
                disabled={locked}
              />
            ) : (
              <span />
            )}
          </>
        )}
      </div>
      {sentence !== null && (
        <p className="text-body-sm text-muted">{sentence}</p>
      )}
      <RowSentences ctx={ctx} refs={[ref]} />
    </li>
  );
}

function SplitRow({
  ctx,
  label,
  rowRef,
  savedBp,
}: {
  ctx: Ctx;
  label: string;
  rowRef: RowRef;
  savedBp: number;
}) {
  return (
    <div className={GRID}>
      <p className="flex items-center text-body-sm font-medium text-ink sm:min-h-10 sm:pl-[1.75rem]">
        {label}
      </p>
      <span />
      <WeightBox
        ctx={ctx}
        rowRef={rowRef}
        name={label}
        under="Results"
        savedBp={savedBp}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * One weight. A box for somebody who may change it, plain text for somebody who may not, and under
 * it, in plain red words, why the text is not a weight (ours: it cannot be sent). The server's
 * sentences about the row are under the row, not in this narrow column.
 */
export function WeightBox({
  ctx,
  rowRef,
  name,
  under,
  savedBp,
  disabled = false,
}: {
  ctx: Ctx;
  rowRef: RowRef;
  name: string;
  under: string | null;
  savedBp: number;
  /** Greyed, with the reason beside the row it belongs to: kept as it is and not changed here. */
  disabled?: boolean;
}) {
  const key = rowKey(rowRef);
  const text = textFor(ctx.draft, rowRef, savedBp);
  const own = ctx.badBoxes.get(key) ?? null;
  /* Only a box that is not a weight is marked: a server sentence about a row says what is wrong
     in words under the row, and the sum it is about is not any one box. */
  const invalid = own !== null;
  if (!ctx.editable) {
    return (
      <span className="tabular text-body-sm font-medium text-ink">
        {weightLabel(savedBp)}
      </span>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <span aria-hidden="true" className="text-meta text-muted sm:hidden">
        {WEIGHT_LABEL}
      </span>
      <Input
        type="number"
        min={0}
        max={100}
        step={WEIGHT_STEP}
        suffix="%"
        aria-label={weightName(name, under)}
        aria-invalid={invalid ? true : undefined}
        disabled={disabled}
        value={text}
        onChange={(event) =>
          ctx.typeWeight(rowRef, savedBp, event.target.value)
        }
      />
      {own && <p className="text-meta text-danger-text">{own}</p>}
    </div>
  );
}

/**
 * Where a row's score is worked out from. A short picker for somebody who may change it, the plain
 * words for somebody who may not. One option means there is nothing to choose, and the caller draws
 * nothing.
 */
export function WorkedOutBox({
  ctx,
  rowRef,
  name,
  saved,
  options,
  disabled = false,
  showLabel = true,
}: {
  ctx: Ctx;
  rowRef: RowRef;
  name: string;
  saved: WorkedOutFrom;
  options: readonly WorkedOutFrom[];
  /** Greyed, with the reason beside the row it belongs to. */
  disabled?: boolean;
  /** A phone has no column heading, so the picker says what it is. False where a heading already does. */
  showLabel?: boolean;
}) {
  const value = workedFor(ctx.draft, rowRef, saved);
  const labelled = WORKED_OUT_OPTIONS.filter((option) =>
    options.includes(option.value),
  );
  if (!ctx.editable || ctx.workedLocked) {
    return (
      <span className="text-body-sm text-muted">
        {labelled.find((option) => option.value === value)?.label ?? null}
      </span>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      {showLabel && (
        <span aria-hidden="true" className="text-meta text-muted sm:hidden">
          {WORKED_OUT_LABEL}
        </span>
      )}
      <Select
        aria-label={workedOutName(name)}
        value={value}
        disabled={disabled}
        onChange={(event) =>
          ctx.chooseWorked(rowRef, saved, event.target.value as WorkedOutFrom)
        }
      >
        {labelled.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </div>
  );
}
