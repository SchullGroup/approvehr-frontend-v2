"use client";

import { useCallback, useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import {
  Badge,
  Button,
  ConfirmDialog,
  Disclosure,
  Modal,
  Select,
  Switch,
  Tabs,
  useToast,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { LoadState } from "@/components/ui/load-state";
import { HowItWorksPanel } from "@/components/performance/how-it-works-explanation";
import { PreviewBody } from "@/components/performance/scoring-preview";
import {
  RowSentences,
  Sentence,
  WeightBox,
  WorkedOutBox,
  type Ctx,
} from "@/components/performance/structure-editor";
import type {
  AdvancedChange,
  ApiAdvancedCheck,
  ApiAdvancedKey,
  ApiAdvancedSettings,
} from "@/lib/api/advanced-settings";
import type { WorkedOutFrom } from "@/lib/api/performance";
import { weightLabel } from "@/lib/api/performance";
import {
  EMPTY_ADVANCED_DRAFT,
  SECTION_OWN_RATING_OFFERED,
  changesFrom,
  changesKey,
  effectiveStructure,
  isAdvancedDirty,
  isInsideSection,
  keyTouched,
  parseKey,
  sectionNameOf,
  sectionWorkedOf,
  structureOf,
  subsectionOf,
  weightRowsOf,
  withoutKey,
  type AdvancedDraft,
  type KeyKind,
  type RowSpec,
} from "@/lib/performance/advanced-settings";
import {
  ADVANCED_SUBJECT,
  ADVANCED_TAB_HOW,
  ADVANCED_TAB_SETTINGS,
  ADVANCED_TITLE,
  CHECK_WAITING,
  COMPANY_ONLY_HEADING,
  FOLLOWS_COMPANY,
  HOW_ABSENT,
  NOT_ALLOWED,
  NOT_SAVED_YET,
  OLD_MATHS_TITLE,
  RESET_DONE,
  RESET_LABEL,
  SAVED_TITLE,
  SOURCE_COMPANY,
  SOURCE_PERIOD,
  WEIGHTED_NOT_IN_USE,
  WEIGHTED_OFF_TEXT,
  WEIGHTED_ON_TEXT,
  WEIGHTED_SWITCH_LABEL,
} from "@/lib/performance/advanced-settings-wording";
import {
  PREVIEW_INTRO,
  PREVIEW_TITLE,
} from "@/lib/performance/scoring-preview-wording";
import { splitEvenly } from "@/lib/performance/setup-weights";
import {
  checkFromWire,
  rowKey,
  typedProblems,
  typedSumOf,
  workedKey,
  type RowRef,
  type Structure,
  type StructureProblem,
} from "@/lib/performance/structure";
import {
  STRUCTURE_CHECK_FAILED,
  STRUCTURE_DISCARD_LABEL,
  STRUCTURE_FIX_BOXES,
  STRUCTURE_NOTHING_CHANGED,
  STRUCTURE_SAVE_LABEL,
  SPLIT_EVENLY_LABEL,
  TASKS_NOT_COUNTED,
  TEXT_NEVER_SCORED,
  WORKED_OUT_OPTIONS,
  asTyped,
  workedOutName,
} from "@/lib/performance/structure-wording";
import { WEIGHT_SUBSECTIONS_NOTE } from "@/lib/performance/subsections-wording";
import { whoIsAsked } from "@/lib/performance/who-is-asked";
import { bpToText } from "@/lib/performance/weight-text";
import type { useAdvancedSettings } from "@/lib/store/advanced-settings";
import { useOpenSession } from "@/lib/use-open-session";
import { useDebounced } from "@/lib/use-debounced";
import { useFetched } from "@/lib/use-fetched";
import { actionMessage } from "@/lib/use-action";
import { appraisalWords } from "@/lib/performance/stage-words";

/** How long a pause in typing is before the draft is asked about. */
const SETTLE_MS = 450;

export type AdvancedRead = ReturnType<typeof useAdvancedSettings>;

/**
 * A period's Advanced settings: the settings it scores on, and how a score is made, in a popup.
 *
 * ## One row for every setting the server says a period can change
 *
 * The rows are the server's `keys`, in its order, drawn with the same boxes the company's own editor
 * uses, so a weight is the same row in both places. Each reads **Company setting** until it is changed
 * here and then **Changed for this period**, with **Use the company setting** to go back. A key this
 * version does not know is listed with its source and has no control.
 *
 * ## Sets are held and sent whole, with one Save
 *
 * Weights that have to add up are one setting: moving one of three moves a total, so a weight on its
 * own is never wrong and never sent. What is typed is held as a diff over what the period holds, the
 * draft is asked about once typing settles (the server's dry run), and **Save opens only on an answer
 * to the draft as it now stands** (the answer is matched against the live draft, never the settled one:
 * between a keystroke and the timer the old answer is still in hand). A warning does not shut Save; a
 * blocker does, and the server says which is which. After a Save the form keeps what was typed until the
 * period is read again, so it never shows the old values for a moment under the person who saved.
 *
 * ## Where a sentence is shown
 *
 * Every sentence about a rule is the server's and is drawn as it came: a problem beside the row it is
 * about (never a banner), a problem about no row and what Start would say beside Save, the reason a
 * period is read only, and the one line about what a period cannot change. Nothing here writes a rule.
 *
 * ## A period that has started
 *
 * Opens read only with the server's reason and the structure frozen at Start. A started period on the
 * old maths shows the server's sentence and no controls. A reader who may not manage settings sees it
 * read only with the reason beside it.
 *
 * ## A new form on every open
 *
 * The wrapper holds nothing but `useOpenSession`; the form owns every field, so a draft is never
 * carried from one opening to the next.
 */
export function AdvancedSettingsDialog({
  open,
  onClose,
  cycleId,
  periodName,
  advanced,
}: {
  open: boolean;
  onClose: () => void;
  cycleId: string;
  periodName: string;
  advanced: AdvancedRead;
}) {
  const session = useOpenSession(open, cycleId);
  return (
    <AdvancedSettingsForm
      key={session}
      open={open}
      onClose={onClose}
      cycleId={cycleId}
      periodName={periodName}
      advanced={advanced}
    />
  );
}

type Pending = {
  /** The read the person saw when they pressed Save or reset: the draft goes when a different one lands. */
  read: ApiAdvancedSettings;
  apply: (draft: AdvancedDraft) => AdvancedDraft;
};

function AdvancedSettingsForm({
  open,
  onClose,
  cycleId,
  periodName,
  advanced,
}: {
  open: boolean;
  onClose: () => void;
  cycleId: string;
  periodName: string;
  advanced: AdvancedRead;
}) {
  const toast = useToast();
  const { read } = advanced;
  const [tab, setTab] = useState<"settings" | "how">("settings");
  const [adv, setAdv] = useState<AdvancedDraft>(EMPTY_ADVANCED_DRAFT);
  const [pending, setPending] = useState<Pending | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [resetting, setResetting] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  /* What was saved or reset is kept on screen until the period is read again, then the draft lets go of
     it. Adjusted during render, not in an effect. */
  if (pending !== null && read !== pending.read) {
    setPending(null);
    setAdv(pending.apply(adv));
  }

  const structure = useMemo(() => (read ? structureOf(read) : null), [read]);
  const editable = read?.editable === true;
  const keys = read?.keys;
  const dirty = isAdvancedDirty(adv);

  const changes = useMemo<AdvancedChange[]>(
    () => (read && structure ? changesFrom(read.keys, structure, adv) : []),
    [read, structure, adv],
  );
  const effective = useMemo(
    () => (structure ? effectiveStructure(structure, adv) : null),
    [structure, adv],
  );
  const badBoxes = useMemo(
    () =>
      effective
        ? typedProblems(effective, adv.draft)
        : new Map<string, string>(),
    [effective, adv.draft],
  );
  const live = changesKey(changes);
  const settled = useDebounced(live, SETTLE_MS);
  const askable = editable && changes.length > 0 && badBoxes.size === 0;
  const { check: runCheck } = advanced;
  const load = useCallback(
    async (signal: AbortSignal): Promise<ApiAdvancedCheck> =>
      runCheck(JSON.parse(settled) as AdvancedChange[], signal),
    [runCheck, settled],
  );
  const checked = useFetched<ApiAdvancedCheck>(
    `advanced-check|${cycleId}|${settled}`,
    askable && settled === live,
    load,
  );
  /* An answer is current only for the draft it was asked about. */
  const answer = settled === live ? checked.data : null;
  const checking = askable && answer === null && checked.error === null;

  /* What is said, and about which row: the check of the draft while there is one, otherwise the
     problems of what the period holds. */
  const said = useMemo<StructureProblem[]>(() => {
    if (!structure) return [];
    if (dirty && answer)
      return checkFromWire(structure, {
        ok: answer.ok,
        problems: answer.problems,
      }).problems;
    return dirty ? [] : structure.problems;
  }, [structure, dirty, answer]);
  const sayStart = dirty
    ? (answer?.startRefusal ?? null)
    : (read?.startRefusal ?? null);
  /* What Start would say is usually a problem's sentence with a tail. Where that problem is already
     drawn (beside its row or beside Save) it is not said a second time. */
  const startRefusal =
    sayStart !== null &&
    said.some((problem) => sayStart.includes(problem.sentence))
      ? null
      : sayStart;

  const byRow = useMemo(() => {
    const map = new Map<string, StructureProblem[]>();
    for (const problem of said)
      for (const ref of problem.refs) {
        const key = rowKey(ref);
        map.set(key, [...(map.get(key) ?? []), problem]);
      }
    return map;
  }, [said]);

  /* Which rows are drawn somewhere on the page: a sentence about none of them is said beside Save. */
  const drawn = useMemo(() => {
    const rows = new Set<string>();
    if (!effective || !keys) return rows;
    for (const one of keys) {
      const kind = parseKey(one.key);
      if (kind === null) continue;
      for (const row of weightRowsOf(kind, effective))
        rows.add(rowKey(row.ref));
    }
    return rows;
  }, [effective, keys]);
  const loose = said.filter(
    (problem) => !problem.refs.some((ref) => drawn.has(rowKey(ref))),
  );

  const canSave = askable && answer?.ok === true && !saving && pending === null;
  const busy = saving || pending !== null || resetting !== null;

  const typeWeight = (ref: RowRef, savedBp: number, text: string) => {
    setSaveError(null);
    const key = rowKey(ref);
    const next = { ...adv.draft.text };
    if (text === bpToText(savedBp)) delete next[key];
    else next[key] = text;
    setAdv({ ...adv, draft: { ...adv.draft, text: next } });
  };
  const setMany = (
    entries: { ref: RowRef; savedBp: number; text: string }[],
  ) => {
    setSaveError(null);
    const next = { ...adv.draft.text };
    for (const entry of entries) {
      const key = rowKey(entry.ref);
      if (entry.text === bpToText(entry.savedBp)) delete next[key];
      else next[key] = entry.text;
    }
    setAdv({ ...adv, draft: { ...adv.draft, text: next } });
  };
  const chooseWorked = (
    ref: RowRef,
    saved: WorkedOutFrom,
    value: WorkedOutFrom,
  ) => {
    const key = workedKey(ref);
    if (key === null) return;
    setSaveError(null);
    const next = { ...adv.draft.worked };
    if (value === saved) delete next[key];
    else next[key] = value;
    setAdv({ ...adv, draft: { ...adv.draft, worked: next } });
  };
  const chooseSectionWorked = (
    sectionId: string,
    saved: WorkedOutFrom,
    value: WorkedOutFrom,
  ) => {
    setSaveError(null);
    const next = { ...adv.sectionWorked };
    if (value === saved) delete next[sectionId];
    else next[sectionId] = value;
    setAdv({ ...adv, sectionWorked: next });
  };
  const chooseWeighted = (saved: boolean, value: boolean) => {
    setSaveError(null);
    setAdv({ ...adv, weightSubsections: value === saved ? null : value });
  };

  const onSave = async () => {
    if (!canSave || !read) return;
    setSaving(true);
    setSaveError(null);
    try {
      await advanced.save(changes);
      setPending({ read, apply: () => EMPTY_ADVANCED_DRAFT });
      toast.push({ tone: "success", title: SAVED_TITLE });
    } catch (caught) {
      setSaveError(actionMessage(caught, "the settings"));
    } finally {
      setSaving(false);
    }
  };

  const onReset = async (info: ApiAdvancedKey, kind: KeyKind | null) => {
    if (!read || busy) return;
    setResetting(info.key);
    setSaveError(null);
    try {
      await advanced.reset(info.key);
      setPending({
        read,
        apply: (draft) => (kind ? withoutKey(draft, kind) : draft),
      });
      toast.push({
        tone: "success",
        title: RESET_DONE,
        detail: appraisalWords(info.label),
      });
    } catch (caught) {
      setSaveError(actionMessage(caught, "the change"));
    } finally {
      setResetting(null);
    }
  };

  const requestClose = () => {
    if (busy) return;
    if (dirty) setAsking(true);
    else onClose();
  };

  /* What sits beside Save, in the order a person needs it. */
  const status = !editable
    ? null
    : !dirty
      ? STRUCTURE_NOTHING_CHANGED
      : badBoxes.size > 0
        ? STRUCTURE_FIX_BOXES
        : checking
          ? CHECK_WAITING
          : checked.error !== null && answer === null
            ? STRUCTURE_CHECK_FAILED
            : null;

  const ctx: Ctx | null =
    effective && structure
      ? {
          draft: adv.draft,
          editable,
          weighted: effective.useSubsections && effective.weightSubsections,
          subsectionsShown: effective.useSubsections,
          byRow,
          notesByRow: new Map(),
          badBoxes,
          typeWeight,
          setMany,
          chooseWorked,
          // A period's set has the company's shape: no row it is never asked, nothing locked. Those two
          // belong to a department's weights (the editor's own defaults say the same).
          unavailable: new Map(),
          workedLocked: false,
        }
      : null;

  const footer = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {/* Capped, so a long server sentence cannot take a phone's whole screen from the rows above it. */}
      <div className="mr-auto flex max-h-[30dvh] min-w-0 flex-col gap-1 overflow-y-auto">
        {tab === "settings" && dirty && status && (
          <p role="status" className="text-body-sm text-muted">
            {status}
          </p>
        )}
        {tab === "settings" &&
          loose.map((problem) => (
            <Sentence key={problem.sentence} problem={problem} />
          ))}
        {tab === "settings" && startRefusal && (
          <p role="status" className="text-body-sm text-danger-text">
            {startRefusal}
          </p>
        )}
        {saveError && (
          <p role="alert" className="text-body-sm text-ink">
            {saveError}
          </p>
        )}
      </div>
      {/* Nothing to save and nothing to discard until something is changed, so neither is drawn. */}
      {editable && tab === "settings" && dirty && (
        <>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              setAdv(EMPTY_ADVANCED_DRAFT);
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
      <Button variant="outline" disabled={busy} onClick={requestClose}>
        Close
      </Button>
    </div>
  );

  return (
    <>
      <Modal
        open={open}
        onClose={requestClose}
        unsaved={false}
        title={ADVANCED_TITLE}
        description={periodName}
        size="xl"
        footer={footer}
      >
        <Tabs
          items={[
            { id: "settings", label: ADVANCED_TAB_SETTINGS },
            { id: "how", label: ADVANCED_TAB_HOW },
          ]}
          value={tab}
          onChange={(next) => setTab(next as "settings" | "how")}
        >
          {tab === "settings" && (
            <LoadState
              loading={advanced.loading}
              error={advanced.error}
              hasData={read !== null || advanced.oldMaths !== null}
              subject={ADVANCED_SUBJECT}
              onRetry={advanced.reload}
              skeleton="list"
            >
              {advanced.oldMaths !== null ? (
                <div className="flex flex-col gap-1 pt-4">
                  <p className="text-body-sm font-semibold text-ink">
                    {OLD_MATHS_TITLE}
                  </p>
                  <p className="text-body-sm text-muted">{advanced.oldMaths}</p>
                </div>
              ) : read && structure && effective && ctx ? (
                /* Every control is disabled, not turned into text, while a write is out: what was typed
                   stays where it is, so the old values are not shown for a moment under the person who
                   just pressed Save, and nothing is typed that the finished write would then drop. */
                <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0">
                  <SettingsBody
                    read={read}
                    structure={effective}
                    adv={adv}
                    ctx={ctx}
                    editable={editable}
                    busy={busy}
                    resetting={resetting}
                    onReset={(info, kind) => void onReset(info, kind)}
                    chooseWeighted={chooseWeighted}
                    chooseSectionWorked={chooseSectionWorked}
                    baseWeighted={structure.weightSubsections}
                  />
                </fieldset>
              ) : null}
            </LoadState>
          )}
          {tab === "how" && (
            <div className="pt-4">
              <HowItWorksPanel
                cycleId={cycleId}
                whenAbsent={
                  <p className="text-body-sm text-muted">{HOW_ABSENT}</p>
                }
              />
            </div>
          )}
        </Tabs>
      </Modal>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          onClose();
        }}
        title="Close without saving?"
        body="The changes you have made here and not saved will be lost."
        confirmLabel="Close without saving"
        cancelLabel="Keep editing"
        tone="primary"
      />
    </>
  );
}

/* -------------------------------------------------------------------------- */

function SettingsBody({
  read,
  structure,
  adv,
  ctx,
  editable,
  busy,
  resetting,
  onReset,
  chooseWeighted,
  chooseSectionWorked,
  baseWeighted,
}: {
  read: ApiAdvancedSettings;
  /** The structure with the Weight subsections switch as the draft has it. */
  structure: Structure;
  adv: AdvancedDraft;
  ctx: Ctx;
  editable: boolean;
  busy: boolean;
  resetting: string | null;
  onReset: (info: ApiAdvancedKey, kind: KeyKind | null) => void;
  chooseWeighted: (saved: boolean, value: boolean) => void;
  chooseSectionWorked: (
    sectionId: string,
    saved: WorkedOutFrom,
    value: WorkedOutFrom,
  ) => void;
  baseWeighted: boolean;
}) {
  const parsed = read.keys.map((info) => ({ info, kind: parseKey(info.key) }));
  const top = parsed.filter((one) => !isInsideSection(one.kind));
  const inside = parsed.filter((one) => isInsideSection(one.kind));
  const insideOpen = inside.some(
    ({ info, kind }) =>
      info.source === "PERIOD" ||
      (kind !== null && keyTouched(kind, adv, structure)) ||
      weightRowsOf(kind ?? { kind: "weightSubsections" }, structure).some(
        (row) => ctx.byRow.has(rowKey(row.ref)),
      ),
  );
  const [chosen, setChosen] = useState<boolean | null>(null);

  const block = (one: (typeof parsed)[number]) => (
    <KeyBlock
      key={one.info.key}
      info={one.info}
      kind={one.kind}
      structure={structure}
      adv={adv}
      ctx={ctx}
      editable={editable}
      busy={busy}
      resetting={resetting === one.info.key}
      onReset={() => onReset(one.info, one.kind)}
      chooseWeighted={chooseWeighted}
      chooseSectionWorked={chooseSectionWorked}
      baseWeighted={baseWeighted}
    />
  );

  return (
    <div className="flex flex-col gap-5 pt-4">
      {read.lockedWords ? (
        <p className="text-body-sm text-muted">{read.lockedWords}</p>
      ) : !editable ? (
        <p className="text-body-sm text-muted">{NOT_ALLOWED}</p>
      ) : (
        <p className="text-body-sm text-muted">{FOLLOWS_COMPANY}</p>
      )}

      <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
        {top.map(block)}
      </ul>

      {inside.length > 0 && (
        <Disclosure
          level={3}
          title="Inside each section"
          open={chosen ?? insideOpen}
          onToggle={() => setChosen(!(chosen ?? insideOpen))}
          keepMounted
        >
          <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
            {inside.map(block)}
          </ul>
        </Disclosure>
      )}

      <Disclosure level={3} title={COMPANY_ONLY_HEADING}>
        <CompanyOnly read={read} structure={structure} />
      </Disclosure>

      {read.preview !== null && (
        <Disclosure level={3} title={PREVIEW_TITLE}>
          <p className="pb-2 text-body-sm text-muted">{PREVIEW_INTRO}</p>
          <div className="rounded-lg border border-line">
            <PreviewBody preview={read.preview} />
          </div>
        </Disclosure>
      )}
    </div>
  );
}

/** What a period follows and cannot change: the server's one sentence, and each value as it stands. */
function CompanyOnly({
  read,
  structure,
}: {
  read: ApiAdvancedSettings;
  structure: Structure;
}) {
  const sections = new Map<
    string,
    { name: string; askedOf: string; managersOnly: boolean }
  >();
  for (const appraisal of structure.appraisals)
    for (const section of appraisal.sections)
      if (!sections.has(section.id))
        sections.set(section.id, {
          name: section.name,
          askedOf: whoIsAsked(section.askedOf),
          managersOnly: section.managersOnly,
        });
  return (
    <div className="flex flex-col gap-2">
      <p className="text-body-sm text-muted">{read.companyOnlyWords}</p>
      {sections.size > 0 && (
        <ul className="flex flex-col gap-1 text-body-sm text-ink">
          {[...sections.entries()].map(([id, section]) => (
            <li key={id} className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium">{section.name}</span>
              <span className="text-muted">
                {section.askedOf}
                {section.managersOnly ? ", managers only" : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * One setting of the period: its name as the server gives it, where its value comes from, the way back
 * to the company's value, and the boxes it holds.
 */
function KeyBlock({
  info,
  kind,
  structure,
  adv,
  ctx,
  editable,
  busy,
  resetting,
  onReset,
  chooseWeighted,
  chooseSectionWorked,
  baseWeighted,
}: {
  info: ApiAdvancedKey;
  kind: KeyKind | null;
  structure: Structure;
  adv: AdvancedDraft;
  ctx: Ctx;
  editable: boolean;
  busy: boolean;
  resetting: boolean;
  onReset: () => void;
  chooseWeighted: (saved: boolean, value: boolean) => void;
  chooseSectionWorked: (
    sectionId: string,
    saved: WorkedOutFrom,
    value: WorkedOutFrom,
  ) => void;
  baseWeighted: boolean;
}) {
  const [chosen, setChosen] = useState<boolean | null>(null);
  const edited = kind !== null && keyTouched(kind, adv, structure);
  const rows = kind ? weightRowsOf(kind, structure) : [];
  /* A subsection set is drawn only while subsections are weighted, unless the period holds a change
     for it: then it is drawn so it can be seen and put back. */
  const hidden =
    kind?.kind === "subsections" &&
    rows.length === 0 &&
    info.source !== "PERIOD";
  if (hidden) return null;

  const source =
    info.source === "PERIOD"
      ? SOURCE_PERIOD
      : info.source === "COMPANY"
        ? SOURCE_COMPANY
        : null;

  /* The blocks that are a list under an appraisal fold away; a single choice or switch, and the
     three appraisal weights, are always in sight. */
  const folds =
    rows.length > 1 &&
    (kind?.kind === "sections" ||
      kind?.kind === "subsections" ||
      kind?.kind === "resultsSplit");

  const state = (
    <>
      {source && (
        <Badge tone={info.source === "PERIOD" ? "accent" : "neutral"} size="sm">
          {source}
        </Badge>
      )}
      {edited && <span className="text-meta text-muted">{NOT_SAVED_YET}</span>}
      {editable && info.source === "PERIOD" && (
        <Button
          variant="ghost"
          size="sm"
          loading={resetting}
          disabled={busy}
          aria-label={`${RESET_LABEL}, ${appraisalWords(info.label)}`}
          onClick={onReset}
        >
          <RotateCcw aria-hidden="true" className="size-3.5" />
          {RESET_LABEL}
        </Button>
      )}
    </>
  );
  const body = kind && (
    <KeyBody
      kind={kind}
      rows={rows}
      structure={structure}
      adv={adv}
      ctx={ctx}
      chooseWeighted={chooseWeighted}
      chooseSectionWorked={chooseSectionWorked}
      baseWeighted={baseWeighted}
    />
  );

  if (folds) {
    /* A closed list never hides what is wrong. */
    const wrong = rows.some(
      (row) =>
        ctx.byRow.has(rowKey(row.ref)) || ctx.badBoxes.has(rowKey(row.ref)),
    );
    return (
      <li>
        <Disclosure
          level={4}
          chevron="start"
          region={false}
          keepMounted
          open={wrong || (chosen ?? true)}
          onToggle={() => setChosen(!(wrong || (chosen ?? true)))}
          title={
            <span className="text-body-sm font-semibold">
              {appraisalWords(info.label)}
            </span>
          }
          aside={
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {state}
            </div>
          }
          className="rounded-none border-0"
          headerClassName="flex flex-wrap items-center justify-between gap-x-3 px-4 py-1.5"
          buttonClassName="items-center px-0 py-1.5 hover:bg-transparent"
          panelClassName="border-t-0 py-0 pb-3 pl-11 [&[hidden]]:hidden"
        >
          {body}
        </Disclosure>
      </li>
    );
  }

  return (
    <li className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h4 className="min-w-0 flex-1 basis-80 text-body-sm font-semibold text-ink">
          {appraisalWords(info.label)}
        </h4>
        {state}
      </div>
      {body}
    </li>
  );
}

const ROW_GRID =
  "grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_8.5rem] sm:items-center";
/* A worked out from choice has no name of its own: the key's heading above it is the name. */
const CHOICE_WIDTH = "w-full sm:w-48";

function KeyBody({
  kind,
  rows,
  structure,
  adv,
  ctx,
  chooseWeighted,
  chooseSectionWorked,
  baseWeighted,
}: {
  kind: KeyKind;
  rows: RowSpec[];
  structure: Structure;
  adv: AdvancedDraft;
  ctx: Ctx;
  chooseWeighted: (saved: boolean, value: boolean) => void;
  chooseSectionWorked: (
    sectionId: string,
    saved: WorkedOutFrom,
    value: WorkedOutFrom,
  ) => void;
  baseWeighted: boolean;
}) {
  switch (kind.kind) {
    case "weightSubsections": {
      const on = adv.weightSubsections ?? baseWeighted;
      const unavailable = !structure.useSubsections;
      /* A reader who may not change it sees the value as text, not a greyed switch. */
      if (!ctx.editable)
        return (
          <p className="text-body-sm text-ink">
            {unavailable
              ? WEIGHTED_NOT_IN_USE
              : on
                ? WEIGHTED_ON_TEXT
                : WEIGHTED_OFF_TEXT}
          </p>
        );
      return (
        <div className="flex flex-col gap-2">
          <Switch
            aria-label={WEIGHTED_SWITCH_LABEL}
            label={
              <span className="inline-flex items-center gap-1.5">
                {WEIGHTED_SWITCH_LABEL}
                <InfoTooltip
                  label="About weighting subsections"
                  text={WEIGHT_SUBSECTIONS_NOTE}
                />
              </span>
            }
            checked={on && !unavailable}
            disabled={unavailable}
            onChange={(event) =>
              chooseWeighted(baseWeighted, event.target.checked)
            }
          />
          {unavailable && (
            <p className="text-body-sm text-muted">{WEIGHTED_NOT_IN_USE}</p>
          )}
        </div>
      );
    }
    case "appraisalWeights":
    case "sections":
    case "subsections":
      return (
        <WeightSet
          rows={rows}
          ctx={ctx}
          kind={kind}
          sectionName={
            kind.kind === "subsections"
              ? sectionNameOf(structure, kind.sectionId)
              : null
          }
        />
      );
    case "resultsSplit": {
      const split = structure.appraisals.find(
        (one) => one.appraisal === "RESULTS",
      )?.split;
      return (
        <div className="flex flex-col gap-2">
          <WeightSet rows={rows} ctx={ctx} kind={kind} sectionName={null} />
          {split && !split.tasksAvailable && (
            <p className="text-body-sm text-muted">{TASKS_NOT_COUNTED}</p>
          )}
        </div>
      );
    }
    case "appraisalWorked": {
      const row = structure.appraisals.find(
        (one) => one.appraisal === kind.appraisal,
      );
      if (!row) return null;
      const ref: RowRef = { kind: "appraisal", appraisal: kind.appraisal };
      return (
        <div className={CHOICE_WIDTH}>
          <WorkedOutBox
            ctx={ctx}
            rowRef={ref}
            name={row.label}
            saved={row.workedOutFrom}
            options={row.options}
            showLabel={false}
          />
        </div>
      );
    }
    case "sectionWorked": {
      const name = sectionNameOf(structure, kind.sectionId);
      const saved = sectionWorkedOf(structure, kind.sectionId);
      if (name === null || saved === null) return null;
      const value = adv.sectionWorked[kind.sectionId] ?? saved;
      return (
        <div className={CHOICE_WIDTH}>
          {ctx.editable && SECTION_OWN_RATING_OFFERED ? (
            <Select
              aria-label={workedOutName(name)}
              value={value}
              onChange={(event) =>
                chooseSectionWorked(
                  kind.sectionId,
                  saved,
                  event.target.value as WorkedOutFrom,
                )
              }
            >
              {WORKED_OUT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          ) : (
            <span className="text-body-sm text-muted">
              {WORKED_OUT_OPTIONS.find((option) => option.value === value)
                ?.label ?? null}
            </span>
          )}
        </div>
      );
    }
    case "subsectionWorked": {
      const sub = subsectionOf(structure, kind.competencyId);
      if (sub === null) return null;
      if (sub.kind === "TEXT")
        return <p className="text-body-sm text-muted">{TEXT_NEVER_SCORED}</p>;
      const ref = structure.appraisals
        .flatMap((appraisal) =>
          appraisal.sections.flatMap((section) =>
            section.subsections
              .filter((one) => one.id === kind.competencyId)
              .map((): RowRef => ({
                kind: "subsection",
                appraisal: appraisal.appraisal,
                id: kind.competencyId,
                parent: section.id,
              })),
          ),
        )
        .at(0);
      if (!ref) return null;
      return (
        <div className={CHOICE_WIDTH}>
          <WorkedOutBox
            ctx={ctx}
            rowRef={ref}
            name={sub.name}
            saved={sub.workedOutFrom}
            options={WORKED_OUT_OPTIONS.map((option) => option.value)}
            showLabel={false}
          />
        </div>
      );
    }
  }
}

/** A set of weights: a name and a box for each, what they add up to as typed, and the server's sentences. */
function WeightSet({
  rows,
  ctx,
  kind,
  sectionName,
}: {
  rows: RowSpec[];
  ctx: Ctx;
  kind: KeyKind;
  /** For a subsection set: the section it is inside, so its Split evenly says which one. */
  sectionName: string | null;
}) {
  const sum = typedSumOf(ctx.draft, rows);
  /* "As typed" only once something in the set has been typed over. */
  const typed = rows.some((row) => rowKey(row.ref) in ctx.draft.text);
  /* Whole percents, the remainder to the first: what "Split evenly" puts in the boxes. */
  const splittable =
    kind.kind === "subsections" && ctx.editable
      ? rows.filter((row) => row.ref.kind === "subsection")
      : [];
  const shares = splitEvenly(splittable.map((row) => rowKey(row.ref)));
  const other = rows.find((row) => row.ref.kind === "other");
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-3">
        {rows.map((row) => (
          <li key={rowKey(row.ref)} className="flex flex-col gap-1">
            <div className={ROW_GRID}>
              <p className="flex min-w-0 flex-wrap items-center gap-2 text-body-sm text-ink">
                {row.name}
                {row.managersOnly && (
                  <Badge tone="neutral" size="sm">
                    Managers only
                  </Badge>
                )}
              </p>
              <WeightBox
                ctx={ctx}
                rowRef={row.ref}
                name={row.name}
                under={row.under}
                savedBp={row.bp}
              />
            </div>
            <RowSentences ctx={ctx} refs={[row.ref]} />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="tabular text-meta text-muted">
          {sum === null
            ? null
            : `Total ${typed ? (asTyped(sum) ?? weightLabel(sum)) : weightLabel(sum)}`}
        </p>
        {splittable.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            aria-label={
              sectionName
                ? `${SPLIT_EVENLY_LABEL}, inside ${sectionName}`
                : SPLIT_EVENLY_LABEL
            }
            onClick={() =>
              ctx.setMany([
                ...splittable.map((row) => ({
                  ref: row.ref,
                  savedBp: row.bp,
                  text: String(shares[rowKey(row.ref)] ?? 0),
                })),
                /* The subsections share the whole of it, so the other questions take none. */
                ...(other
                  ? [{ ref: other.ref, savedBp: other.bp, text: "0" }]
                  : []),
              ])
            }
          >
            {SPLIT_EVENLY_LABEL}
          </Button>
        )}
      </div>
    </div>
  );
}
