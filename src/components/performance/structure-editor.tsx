"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import {
  AttentionMark,
  Button,
  Input,
  LEDGER_TABLE,
  Modal,
  Select,
  StatusLine,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { useOpened } from "@/components/payroll/use-opened";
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
  totalsOff,
  typedProblems,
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
  COUNT_EQUALLY,
  OTHER_QUESTIONS_NAME,
  OTHER_QUESTIONS_NOTE,
  SPLIT_EVENLY_LABEL,
  STRUCTURE_CHECK_FAILED,
  STRUCTURE_SAVE_LABEL,
  TASKS_NOT_COUNTED,
  TEXT_NEVER_SCORED,
  UNDER_OVERALL_RATING,
  WEIGHT_LABEL,
  WORKED_OUT_LABEL,
  WORKED_OUT_OPTIONS,
  appraisalDecides,
  totalOffWords,
  weightName,
  workedOutName,
} from "@/lib/performance/structure-wording";
import {
  NOT_ASKED_HERE,
  sectionKey,
  subsectionKey,
} from "@/lib/performance/department-weights";
import { NOT_COUNTED } from "@/lib/performance/scoring-preview-wording";
import { WEIGHT_STEP, bpToText } from "@/lib/performance/weight-text";
import { splitEvenly } from "@/lib/performance/setup-weights";
import { WEIGHTS_WHEN } from "@/app/(app)/settings/performance/setting-copy";
import { useDebounced } from "@/lib/use-debounced";
import { useFetched } from "@/lib/use-fetched";
import { actionMessage } from "@/lib/use-action";

/** How long a pause in typing is before the draft is asked about. */
const SETTLE_MS = 450;

/**
 * Weights as one table: each part of the score, what is inside it, and one box a line.
 *
 * ## Nothing is sent until the whole set is right
 *
 * Weights are weighed against each other, so no line is "wrong" on its own. What is typed
 * is held as text over the saved structure. While a total is not 100% the foot says what
 * is left to give out, or how much is too much (`totalsOff`), and the server is not asked.
 * Once every total is 100% the draft is asked about (the server's dry run), and **Save
 * sends only a set the server has said yes to, as it now stands**: an answer to an earlier
 * draft is not an answer, and a press with none in hand asks first. A warning is said and
 * does not stop it; a blocker does.
 *
 * ## The foot
 *
 * It is there only when there is something to save, and stays in view: what does not add
 * up, which periods the change reaches, Discard and Save. Pressing Save on a set that is
 * not 100% goes to the first box of the total that is off.
 *
 * ## What a line is worked out from
 *
 * It is not a weight, so it is not in the table: pressing a name opens it. The table says
 * it only where a line is worked out from its overall rating, which is not the usual way.
 *
 * ## A part that is no part of the score
 *
 * What is inside a part weighted at nothing decides nothing, so it is one line, until a
 * weight is typed for it or something inside it is wrong.
 *
 * ## A reader who may not change it
 *
 * Sees the values as text, not greyed boxes, with one line saying why.
 */
export function StructureEditor({
  structure,
  editable,
  readOnlyReason,
  checkBody,
  saveBody,
  unavailable = NOTHING_UNAVAILABLE,
  workedLocked = false,
  allowUnchanged = false,
}: {
  structure: Structure;
  /** The server's say (`MANAGE_SETTINGS`) and a live server. */
  editable: boolean;
  /** Null where the page has already said why. */
  readOnlyReason: string | null;
  /** The server's dry run over a whole set. */
  checkBody: (
    body: ApiStructureBody,
    signal: AbortSignal,
  ) => Promise<ApiStructureCheck>;
  /** Saves a whole set. Throws the server's refusal. What it answers is not read. */
  saveBody: (body: ApiStructureBody) => Promise<unknown>;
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
}) {
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [kept, setKept] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** What a press on Save was told, for the very set it asked about. */
  const [told, setTold] = useState<{
    about: string;
    check: StructureCheck;
  } | null>(null);
  const looking = useOpened<Looking>();
  const form = useRef<HTMLFormElement>(null);

  const dirty = isDirty(draft);
  const drafting = editable && (dirty || allowUnchanged);
  const allBad = useMemo(
    () => typedProblems(structure, draft),
    [structure, draft],
  );
  const off = useMemo(
    () =>
      totalsOff(structure, draft, (id) => !unavailable.has(subsectionKey(id))),
    [structure, draft, unavailable],
  );
  const body = useMemo(() => toBody(structure, draft), [structure, draft]);
  const live = JSON.stringify(body);
  const settled = useDebounced(live, SETTLE_MS);
  const askable = drafting && allBad.size === 0 && off.length === 0;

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
  const answer =
    (settled === live ? checked.data : null) ??
    (told?.about === live ? told.check : null);

  /* What is said, and about which row: the check of the draft while there is one, otherwise the
     check of what is saved. A set that may be saved as it stands (`allowUnchanged`) is a draft even
     with nothing typed. While a total is off the foot says so, and nothing older is said beside it. */
  const said = useMemo<StructureProblem[]>(
    () => (drafting ? (answer?.problems ?? []) : structure.problems),
    [drafting, answer, structure.problems],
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

  /* An empty box counts as nothing in the total, which says so. It is marked only once Save is
     pressed, so clearing one to type over it never flashes a warning. */
  const badBoxes = useMemo(
    () =>
      new Map(
        [...allBad].filter(([key]) => pressed || draft.text[key]?.trim()),
      ),
    [allBad, pressed, draft.text],
  );

  const change = (next: Draft) => {
    setSaveError(null);
    setKept(false);
    setDraft(next);
  };
  const typeWeight = (ref: RowRef, savedBp: number, text: string) => {
    const key = rowKey(ref);
    const next = { ...draft.text };
    if (text === bpToText(savedBp)) delete next[key];
    else next[key] = text;
    change({ ...draft, text: next });
  };
  const setMany = (
    entries: { ref: RowRef; savedBp: number; text: string }[],
  ) => {
    const next = { ...draft.text };
    for (const entry of entries) {
      const key = rowKey(entry.ref);
      if (entry.text === bpToText(entry.savedBp)) delete next[key];
      else next[key] = entry.text;
    }
    change({ ...draft, text: next });
  };
  const chooseWorked = (
    ref: RowRef,
    saved: WorkedOutFrom,
    value: WorkedOutFrom,
  ) => {
    const key = workedKey(ref);
    if (key === null) return;
    const next = { ...draft.worked };
    if (value === saved) delete next[key];
    else next[key] = value;
    change({ ...draft, worked: next });
  };
  const discard = () => {
    change(EMPTY_DRAFT);
    setPressed(false);
  };

  /* To the middle of the screen: the foot stays over the bottom of it. */
  const goTo = (key: string) => {
    const box = form.current?.querySelector<HTMLInputElement>(
      `[data-weight="${CSS.escape(key)}"] input`,
    );
    box?.focus({ preventScroll: true });
    box?.scrollIntoView?.({ block: "center" });
  };

  const onSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !drafting) return;
    setPressed(true);
    const [bad] = [...allBad.keys()];
    if (bad !== undefined) return goTo(bad);
    if (off[0]) return goTo(rowKey(off[0].first));
    setSaving(true);
    setSaveError(null);
    try {
      let now = answer;
      if (now === null) {
        now = checkFromWire(
          structure,
          await checkBody(body, new AbortController().signal),
        );
        setTold({ about: live, check: now });
      }
      if (!now.ok) return;
      await saveBody(body);
      setDraft(EMPTY_DRAFT);
      setPressed(false);
      setKept(true);
    } catch (caught) {
      setSaveError(actionMessage(caught, "the weights"));
    } finally {
      setSaving(false);
    }
  };

  const ctx: Ctx = {
    draft,
    editable,
    weighted: structure.useSubsections && structure.weightSubsections,
    subsectionsShown: structure.useSubsections,
    byRow,
    notesByRow,
    badBoxes,
    typeWeight,
    setMany,
    chooseWorked,
    unavailable,
    workedLocked,
  };

  /* One line, whatever is wrong: what does not add up first, then what the server said. */
  const line =
    off.length > 0
      ? off.map(totalOffWords).join(". ")
      : checked.error !== null && answer === null && askable
        ? STRUCTURE_CHECK_FAILED
        : null;

  return (
    <>
      <form
        ref={form}
        noValidate
        onSubmit={(event) => void onSave(event)}
        className="flex flex-col gap-4"
      >
        {!editable && readOnlyReason !== null && (
          <p className="text-body-sm text-muted">{readOnlyReason}</p>
        )}
        {looseNotes.map((note) => (
          <p key={note.sentence} className="text-body-sm text-body">
            {note.sentence}
          </p>
        ))}
        {!drafting &&
          loose.map((problem) => (
            <Sentence key={problem.sentence} problem={problem} />
          ))}
        <TableWrap caption="Weights" className={LEDGER_TABLE}>
          <THead>
            <TH>Part of the score</TH>
            <TH align="right">{WEIGHT_LABEL}</TH>
          </THead>
          {structure.appraisals.map((appraisal) => (
            <Part
              key={appraisal.appraisal}
              appraisal={appraisal}
              ctx={ctx}
              off={off.some((one) => insideOf(appraisal, one.first))}
              onLook={looking.show}
            />
          ))}
        </TableWrap>
        {kept && !drafting && (
          <p role="status" className="text-body-sm text-muted">
            Saved
          </p>
        )}
        {drafting && (
          /* Stays in sight while the weights scroll, so Save is never a hunt. */
          <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-x-6 gap-y-3 border-t border-line bg-surface py-3">
            <div className="mr-auto flex max-h-[30dvh] min-w-0 flex-1 basis-64 flex-col gap-0.5 overflow-y-auto">
              <p role="status" className="tabular text-body-sm font-medium">
                {line !== null && <span className="text-ink">{line}</span>}
              </p>
              {loose.map((problem) => (
                <Sentence key={problem.sentence} problem={problem} />
              ))}
              {saveError && (
                <p role="alert" className="text-body-sm text-ink">
                  {saveError}
                </p>
              )}
              <p className="text-body-sm text-muted">{WEIGHTS_WHEN}</p>
            </div>
            <div className="flex items-center gap-2">
              {dirty && (
                <Button variant="ghost" disabled={saving} onClick={discard}>
                  Discard
                </Button>
              )}
              <Button variant="accent" type="submit" loading={saving}>
                {STRUCTURE_SAVE_LABEL}
              </Button>
            </div>
          </div>
        )}
      </form>
      {looking.about && (
        <WorkedOutDialog
          key={looking.key}
          open={looking.open}
          about={looking.about}
          structure={structure}
          ctx={ctx}
          onClose={looking.close}
        />
      )}
    </>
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

/** Whose pop-up is open: a part of the score, or a section under one. */
type Looking = { appraisal: AppraisalKey; section: string | null };

/** The company's own editor has no row it is never asked. */
const NOTHING_UNAVAILABLE: ReadonlyMap<string, string> = new Map();

/** Whether a total is about something inside a part, and not about the parts themselves. */
function insideOf(appraisal: AppraisalRow, ref: RowRef): boolean {
  if (ref.kind === "appraisal") return false;
  if (ref.kind === "objectives" || ref.kind === "tasks")
    return appraisal.split !== null;
  return ref.appraisal === appraisal.appraisal;
}

/** One server sentence, as it came. */
export function Sentence({ problem }: { problem: StructureProblem }) {
  return (
    <p role="status">
      <StatusLine
        tone="waiting"
        className="items-baseline whitespace-normal text-ink"
      >
        {problem.sentence}
      </StatusLine>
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
    <div className="mt-1 flex flex-col gap-1">
      {problems.map((problem) => (
        <Sentence key={problem.sentence} problem={problem} />
      ))}
    </div>
  );
}

/** How far in a line sits: a part, what is in it, and what is in that. */
const INDENT = ["", "pl-5!", "pl-10!"] as const;

/**
 * One line of the table: a name, what has to be said about it, and its weight. The name is
 * a button where there is something behind it.
 */
function Line({
  name,
  depth,
  muted = false,
  notes = [],
  ctx,
  refs,
  marked = refs,
  info,
  action,
  onOpen,
  children,
}: {
  name: string;
  depth: 0 | 1 | 2;
  muted?: boolean;
  /** Said under the name, and only where it is not the usual way. */
  notes?: (string | null)[];
  ctx: Ctx;
  /** Whose server sentences are said here. */
  refs: RowRef[];
  marked?: RowRef[];
  info?: React.ReactNode;
  action?: React.ReactNode;
  onOpen?: (() => void) | undefined;
  /** The weight. */
  children?: React.ReactNode;
}) {
  const words = `${depth === 0 ? "font-semibold" : depth === 1 ? "font-medium" : "font-normal"} ${muted ? "text-muted" : "text-ink"}`;
  return (
    <TR>
      <th
        scope="row"
        className={`px-4 py-2 text-left align-middle font-normal ${INDENT[depth]}`}
      >
        <span className="flex min-h-9 flex-col justify-center">
          <span className="flex items-center gap-1.5">
            {onOpen ? (
              <button
                type="button"
                onClick={onOpen}
                className={`text-left underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text ${words}`}
              >
                {/* The arrow stays on the line of the last word. */}
                {name.slice(0, name.lastIndexOf(" ") + 1)}
                <span className="whitespace-nowrap">
                  {name.slice(name.lastIndexOf(" ") + 1)}
                  <ChevronRight
                    aria-hidden="true"
                    className="ml-1 inline size-4 align-[-0.2em] text-muted"
                  />
                </span>
              </button>
            ) : (
              <span className={words}>{name}</span>
            )}
            {info}
            <Marks ctx={ctx} refs={marked} />
          </span>
          {notes
            .filter((note) => note !== null)
            .map((note) => (
              <span key={note} className="max-w-prose text-muted">
                {note}
              </span>
            ))}
          {action}
        </span>
        <RowSentences ctx={ctx} refs={refs} />
      </th>
      <TD align="right" className="w-28 whitespace-nowrap py-2 align-top">
        <span className="flex min-h-9 items-center justify-end">
          {children}
        </span>
      </TD>
    </TR>
  );
}

function Part({
  appraisal,
  ctx,
  off,
  onLook,
}: {
  appraisal: AppraisalRow;
  ctx: Ctx;
  /** Something inside it does not add up. */
  off: boolean;
  onLook: (about: Looking) => void;
}) {
  const key = appraisal.appraisal;
  const ref: RowRef = { kind: "appraisal", appraisal: key };
  const typed = bpFor(ctx.draft, ref, appraisal.weightBp);
  const own =
    workedFor(ctx.draft, ref, appraisal.workedOutFrom) === "OVERALL_RATING";
  /* The saved weight counts too, so clearing a box to retype it does not take away what is
     under it. What is wrong is never hidden, whatever the part weighs. */
  const wrong =
    off ||
    appraisal.sections.some((section) =>
      insideRefs(key, section).some(
        (one) => ctx.byRow.has(rowKey(one)) || ctx.badBoxes.has(rowKey(one)),
      ),
    ) ||
    (appraisal.split !== null &&
      (["objectives", "tasks"] as const).some(
        (kind) => ctx.byRow.has(kind) || ctx.badBoxes.has(kind),
      ));
  const open = wrong || (!own && (appraisal.weightBp > 0 || typed > 0));
  const counted = ctx.editable || appraisal.weightBp > 0;
  const { split } = appraisal;
  return (
    <tbody aria-label={appraisal.label} className="divide-y divide-line">
      <Line
        name={appraisal.label}
        depth={0}
        ctx={ctx}
        refs={[ref]}
        notes={[own ? appraisalDecides(appraisal.label) : null]}
        onOpen={
          appraisal.options.length > 1
            ? () => onLook({ appraisal: key, section: null })
            : undefined
        }
      >
        {counted ? (
          <WeightCell
            ctx={ctx}
            rowRef={ref}
            name={appraisal.label}
            under={null}
            savedBp={appraisal.weightBp}
            strong
          />
        ) : (
          <span className="text-muted">{NOT_COUNTED}</span>
        )}
      </Line>
      {open && split && (
        <>
          <Line
            name="Objectives"
            depth={1}
            ctx={ctx}
            refs={[{ kind: "objectives" }]}
            notes={[split.tasksAvailable ? null : TASKS_NOT_COUNTED]}
          >
            <WeightCell
              ctx={ctx}
              rowRef={{ kind: "objectives" }}
              name="Objectives"
              under={appraisal.label}
              savedBp={split.objectivesBp}
            />
          </Line>
          {split.tasksAvailable && (
            <Line
              name="Tasks done"
              depth={1}
              ctx={ctx}
              refs={[{ kind: "tasks" }]}
            >
              <WeightCell
                ctx={ctx}
                rowRef={{ kind: "tasks" }}
                name="Tasks done"
                under={appraisal.label}
                savedBp={split.tasksBp}
              />
            </Line>
          )}
        </>
      )}
      {open &&
        appraisal.sections.map((section) => (
          <Section
            key={section.id}
            appraisal={appraisal}
            section={section}
            ctx={ctx}
            onOpen={() => onLook({ appraisal: key, section: section.id })}
          />
        ))}
    </tbody>
  );
}

/** Every line there is, or could be, for a section under a part. */
function insideRefs(appraisal: AppraisalKey, section: SectionRow): RowRef[] {
  return [
    { kind: "section", appraisal, id: section.id },
    { kind: "other", appraisal, id: section.id },
    ...section.subsections.map((sub): RowRef => ({
      kind: "subsection",
      appraisal,
      id: sub.id,
      parent: section.id,
    })),
  ];
}

function Section({
  appraisal,
  section,
  ctx,
  onOpen,
}: {
  appraisal: AppraisalRow;
  section: SectionRow;
  ctx: Ctx;
  onOpen: () => void;
}) {
  const key = appraisal.appraisal;
  const [ref, otherRef, ...subRefs] = insideRefs(key, section) as [
    RowRef,
    RowRef,
    ...RowRef[],
  ];
  /* A department that is never asked this section: its sentence is the server's. While a set is being
     written there is no box for it, because it cannot carry a weight there. */
  const never = ctx.unavailable.get(sectionKey(section.id)) ?? null;
  const out = never !== null && ctx.editable;
  const own =
    workedFor(ctx.draft, ref, section.workedOutFrom) === "OVERALL_RATING";
  const holds = ctx.subsectionsShown && section.subsections.length > 0 && !out;
  /* Weighted, and scored from what is under it: each has a line of its own. Worked out from
     its overall rating, nothing under it is scored, so there is nothing to weigh. */
  const listed = holds && ctx.weighted && !own;
  const scored = section.subsections.filter((sub) => sub.kind !== "TEXT");
  const spread = () => {
    /* Whole percents, the remainder to the first. The other questions take none: left at what
       was typed, the section would come to more than 100%. */
    const shares = splitEvenly(scored.map((sub) => sub.id));
    ctx.setMany([
      ...scored.map((sub) => ({
        ref: {
          kind: "subsection",
          appraisal: key,
          id: sub.id,
          parent: section.id,
        } as RowRef,
        savedBp: sub.weightBp,
        text: String(shares[sub.id] ?? 0),
      })),
      { ref: otherRef, savedBp: section.otherBp, text: "0" },
    ]);
  };

  return (
    <>
      <Line
        name={section.name}
        depth={1}
        muted={never !== null}
        ctx={ctx}
        /* What is said about a competency is said here where it has no line. */
        refs={listed ? [ref] : [ref, ...subRefs]}
        marked={[ref]}
        notes={[
          section.managersOnly ? "People who lead others only" : null,
          own && !out ? "Worked out from its overall rating" : null,
          never,
        ]}
        onOpen={
          !out && (section.options.length > 1 || holds) ? onOpen : undefined
        }
        action={
          listed && ctx.editable && scored.length > 0 ? (
            <button
              type="button"
              onClick={spread}
              aria-label={`${SPLIT_EVENLY_LABEL}, inside ${section.name} under ${appraisal.label}`}
              className="self-start font-medium text-accent-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
            >
              {SPLIT_EVENLY_LABEL}
            </button>
          ) : undefined
        }
      >
        {out ? (
          <span className="text-muted">{NOT_ASKED_HERE}</span>
        ) : (
          <WeightCell
            ctx={ctx}
            rowRef={ref}
            name={section.name}
            under={appraisal.label}
            savedBp={section.weightBp}
          />
        )}
      </Line>
      {listed &&
        section.subsections.map((sub) => (
          <Subsection
            key={sub.id}
            appraisal={appraisal}
            section={section}
            sub={sub}
            ctx={ctx}
          />
        ))}
      {listed && (
        <Line
          name={OTHER_QUESTIONS_NAME}
          depth={2}
          ctx={ctx}
          refs={[otherRef]}
          info={
            <InfoTooltip
              label="About other questions"
              text={OTHER_QUESTIONS_NOTE}
            />
          }
        >
          <WeightCell
            ctx={ctx}
            rowRef={otherRef}
            name={`${OTHER_QUESTIONS_NAME} in ${section.name}`}
            under={appraisal.label}
            savedBp={section.otherBp}
          />
        </Line>
      )}
    </>
  );
}

function Subsection({
  appraisal,
  section,
  sub,
  ctx,
}: {
  appraisal: AppraisalRow;
  section: SectionRow;
  sub: SubsectionRow;
  ctx: Ctx;
}) {
  const ref: RowRef = {
    kind: "subsection",
    appraisal: appraisal.appraisal,
    id: sub.id,
    parent: section.id,
  };
  const sentence = ctx.unavailable.get(subsectionKey(sub.id)) ?? null;
  return (
    <Line
      name={sub.name}
      depth={2}
      muted={sentence !== null}
      ctx={ctx}
      refs={[ref]}
      notes={[sub.kind === "TEXT" ? TEXT_NEVER_SCORED : null, sentence]}
    >
      {sentence !== null && ctx.editable ? (
        <span className="text-muted">{NOT_ASKED_HERE}</span>
      ) : sub.kind === "TEXT" ? null : (
        <WeightCell
          ctx={ctx}
          rowRef={ref}
          name={sub.name}
          under={appraisal.label}
          savedBp={sub.weightBp}
        />
      )}
    </Line>
  );
}

/** A weight in the table: a box, or for a reader the figure, and in words where it is none. */
function WeightCell({
  strong = false,
  ...props
}: Omit<React.ComponentProps<typeof WeightBox>, "showLabel" | "disabled"> & {
  strong?: boolean;
}) {
  if (!props.ctx.editable)
    return props.savedBp > 0 ? (
      <span className={`tabular text-ink ${strong ? "font-semibold" : ""}`}>
        {weightLabel(props.savedBp)}
      </span>
    ) : (
      <span className="text-muted">{NOT_COUNTED}</span>
    );
  return (
    <span data-weight={rowKey(props.rowRef)} className="block w-28 text-left">
      <WeightBox {...props} showLabel={false} />
    </span>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * What a part or a section is worked out from, and the same for each competency in it.
 *
 * A choice made here is part of the draft, like a weight typed in the table, and is saved
 * with it. A choice belongs to the section and not to the part it was opened from, so it
 * reads the same under both. For a department, and for a reader, it is words.
 */
function WorkedOutDialog({
  open,
  about,
  structure,
  ctx,
  onClose,
}: {
  open: boolean;
  about: Looking;
  structure: Structure;
  ctx: Ctx;
  onClose: () => void;
}) {
  const appraisal = structure.appraisals.find(
    (one) => one.appraisal === about.appraisal,
  );
  const section =
    appraisal?.sections.find((one) => one.id === about.section) ?? null;
  if (!appraisal || (about.section !== null && !section)) return null;
  const partRef: RowRef = { kind: "appraisal", appraisal: about.appraisal };
  const byRating = (ref: RowRef, saved: WorkedOutFrom) =>
    workedFor(ctx.draft, ref, saved) === "OVERALL_RATING";
  const partDecides = byRating(partRef, appraisal.workedOutFrom);
  const row = section ?? appraisal;
  const ref: RowRef = section
    ? { kind: "section", appraisal: about.appraisal, id: section.id }
    : partRef;
  const own = byRating(ref, row.workedOutFrom);
  const picks = ctx.editable && !ctx.workedLocked;
  const subs = section && ctx.subsectionsShown ? section.subsections : [];
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={row === section ? section.name : appraisal.label}
      footer={
        <Button variant="accent" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          {/* A server that sent no choices has none to offer, and absent is not "its
              questions", so nothing is said. */}
          {row.options.length > 1 && (
            <Choice label={WORKED_OUT_LABEL}>
              <WorkedOutBox
                ctx={ctx}
                rowRef={ref}
                name={row === section ? section.name : appraisal.label}
                saved={row.workedOutFrom}
                options={row.options}
                disabled={section !== null && partDecides}
                showLabel={false}
              />
            </Choice>
          )}
          {section !== null && partDecides ? (
            <p className="text-body-sm text-muted">
              {appraisalDecides(appraisal.label)}
            </p>
          ) : (
            own && (
              <p className="text-body-sm text-muted">{UNDER_OVERALL_RATING}</p>
            )
          )}
        </div>
        {subs.length > 0 && !own && !partDecides && (
          <div>
            <h3 className="mb-2 text-body-sm font-semibold text-ink">
              Competencies
            </h3>
            <ul className="divide-y divide-line border-y border-line">
              {subs.map((sub) => {
                const sentence =
                  ctx.unavailable.get(subsectionKey(sub.id)) ?? null;
                return (
                  <li key={sub.id} className="py-2">
                    <Choice label={sub.name}>
                      {sub.kind === "TEXT" ? null : (
                        <WorkedOutBox
                          ctx={ctx}
                          rowRef={{
                            kind: "subsection",
                            appraisal: about.appraisal,
                            id: sub.id,
                            parent: section!.id,
                          }}
                          name={sub.name}
                          saved={sub.workedOutFrom}
                          options={WORKED_OUT_OPTIONS.map((one) => one.value)}
                          showLabel={false}
                        />
                      )}
                    </Choice>
                    {(sub.kind === "TEXT" || sentence !== null) && (
                      <p className="text-body-sm text-muted">
                        {sentence ?? TEXT_NEVER_SCORED}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
            {!ctx.weighted && (
              <p className="mt-3 text-body-sm text-muted">{COUNT_EQUALLY}</p>
            )}
          </div>
        )}
        {picks && (
          <p className="text-body-sm text-muted">
            Kept when you save the weights.
          </p>
        )}
      </div>
    </Modal>
  );
}

/** A name and what it is worked out from, on one line. */
function Choice({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-10 items-center justify-between gap-4">
      <span className="min-w-0 text-body-sm font-medium text-ink">{label}</span>
      <div className="w-44 shrink-0 text-right">{children}</div>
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
  showLabel = true,
}: {
  ctx: Ctx;
  rowRef: RowRef;
  name: string;
  under: string | null;
  savedBp: number;
  /** Greyed, with the reason beside the row it belongs to: kept as it is and not changed here. */
  disabled?: boolean;
  /** False where a column heading already says it on a phone. */
  showLabel?: boolean;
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
      {showLabel && (
        <span aria-hidden="true" className="text-meta text-muted sm:hidden">
          {WEIGHT_LABEL}
        </span>
      )}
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
