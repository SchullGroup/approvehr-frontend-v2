"use client";

import { sourceNote } from "@/lib/demo";
import { useCallback, useState } from "react";
import { Pencil, Plus, Scale, Trash2 } from "lucide-react";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardBody,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  LoadState,
  Modal,
  Select,
  Tabs,
  Textarea,
  useToast,
} from "@/components/ui";
import type { TabItem } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { AppraisalHeading } from "@/components/performance/appraisal-heading";
import { SavedWeightsNote } from "@/components/performance/saved-weights-note";
import { useUrlTab } from "@/hooks/use-url-tab";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import {
  FULL_WEIGHT_BP,
  SCORE_COMPONENT_ORDER,
  isLaterComponent,
  weightLabel,
  weightProblem as totalProblem,
  weightTotalNote,
  type ApiScoringPart,
  type ApiScoringParts,
  type ScoreComponent,
  type WeightSet,
} from "@/lib/api/performance";
import {
  groupByAppraisal,
  groupFigure,
  typedFigure,
} from "@/lib/performance/appraisal-groups";
import { useHeld } from "@/lib/use-held";
import { APPRAISERS_TAB } from "@/lib/performance/appraiser-rule-options";
import type { ManagerAppraisalPart } from "@/lib/performance/overall-mark-wording";
import { useCan } from "@/lib/permissions";
import {
  useScoringParts,
  useScoringPreview,
  useScoringStructure,
  useScoringWeights,
} from "@/lib/store/performance";
import { ScoringPreviewCard } from "@/components/performance/scoring-preview";
import { StructureEditor } from "@/components/performance/structure-editor";
import { fromWire, type Structure } from "@/lib/performance/structure";
import { AppraisersPanel } from "./appraisers-panel";
import { DepartmentsPanel } from "./departments-panel";
import { OverallMarkCard } from "./overall-mark-card";
import { ReviewRoundsCard } from "./review-rounds-card";
import { SectionsPanel } from "./sections-panel";
import { WorkAssistsCard } from "./work-assists-card";
import { WorkInAnswersCard } from "./work-in-answers-card";
import { SCORING_TABS, type ScoringTabId } from "./tabs";
import { WorkRecordCard } from "./work-record-card";
import { NEXT_PERIOD, READ_ONLY_MANY } from "./setting-copy";

const TAB_ITEMS: TabItem[] = [
  { id: "weights", label: "Parts of the score" },
  { id: "sections", label: "Sections" },
  { id: "departments", label: "Departments" },
  { id: "appraisers", label: APPRAISERS_TAB },
  { id: "marks", label: "Rating names" },
  { id: "records", label: "Records" },
];

/** The source the appraisers' overall mark is scored from. */
const MANAGER_SOURCE: ScoreComponent = "MANAGER_APPRAISAL";

/**
 * The parts an appraisal mark is made of, as a list the company writes.
 *
 * Each part has the company's own name, a description, a weight and the source
 * its mark is scored from. Saved parts show as plain rows with an edit and a
 * delete icon; nothing is an open box until somebody chooses to edit. A company
 * that signs up starts with no parts.
 *
 * Each source backs one part at most, so a source another part uses is not
 * offered. Nothing here computes anybody's mark; the API does that, once.
 *
 * ## The weights add up to 100%, and nothing else is saved (L14)
 *
 * The owner's rule (UAT 23 Nov): a part's weight is its share of the score, so
 * the weights add up to exactly 100%, here and on a period. Parts are saved
 * one at a time, and a total cannot be checked one part at a time: adding a
 * part, or lowering one, moves the total off 100% on the way to the next one.
 * So a weight is never changed in a part's own dialog. A new part starts at 0%,
 * the weights are changed together in one editor whose Save stays shut until
 * they add up to 100%, and that editor sends the whole set in one write
 * (`PUT /performance/scoring-weights`). A part that still counts for something
 * is not deleted; its weight goes to the others first.
 */

/** One basis point, the smallest weight the API holds, as a percent step. */
const STEP = "0.01";

/** Percent text to integer basis points. Never a float in the payload. */
function toBp(text: string): number {
  const value = Number(text);
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(FULL_WEIGHT_BP, Math.round(value * 100)));
}

function weightTextProblem(text: string): string | null {
  const value = Number(text);
  if (text.trim() === "" || !Number.isFinite(value)) return "Enter a weight.";
  if (value < 0 || value > 100) return "A number between 0 and 100.";
  return null;
}

type Draft = {
  /** The part being edited, or null for a new one. */
  id: string | null;
  name: string;
  source: ScoreComponent | "";
  description: string;
};

const draftOf = (part: ApiScoringPart): Draft => ({
  id: part.id,
  name: part.name,
  source: part.source,
  description: part.description ?? "",
});

/** A part's saved weight as the text its field starts with. 2500 becomes "25". */
const textOf = (part: ApiScoringPart): string => String(part.weightBp / 100);

/**
 * The whole set the weights editor sends: each part's typed weight under its
 * source, 0 for a source with no part, and Manager appraisal only where the
 * server lists it (a server that predates it drops the key, and a 0 sent to one
 * that has it would write over a weight). The API skips a 0 for a source the
 * company has no part for, so this never brings a deleted part back.
 */
export function weightSetOf(
  view: ApiScoringParts,
  typed: Record<string, string>,
): WeightSet {
  const set: Partial<Record<ScoreComponent, number>> = {};
  for (const component of SCORE_COMPONENT_ORDER) {
    const part = view.parts.find((one) => one.source === component);
    if (part) set[component] = toBp(typed[part.id] ?? textOf(part));
    else if (
      !isLaterComponent(component) ||
      view.sources.some((one) => one.source === component)
    )
      set[component] = 0;
  }
  return set as WeightSet;
}

export function ScoringWeightsForm({
  scale,
  initialTab = "weights",
}: {
  /** The "what a mark is called" form, shown on its own tab. */
  scale: React.ReactNode;
  initialTab?: ScoringTabId;
}) {
  const [tab, changeTab] = useUrlTab<ScoringTabId>(initialTab, SCORING_TABS);
  const scoring = useScoringParts();
  const structure = useScoringStructure();

  /* What this side knows about the Manager appraisal source, for the overall-mark
     card: a server that lists it as a source has the part, whether or not the
     company has written a part from it yet; one that does not list it predates it;
     and with the parts not in (loading, or failed) nothing is known, so nothing
     is said about whether a manager's form asks for a mark. Treating "not in yet"
     as "no part" printed "is not counted in it" on a server that has it. The
     company's own name for the part is what the card uses when there is one. */
  const managerSource = scoring.parts?.sources.find(
    (source) => source.source === MANAGER_SOURCE,
  );
  const managerPart = scoring.parts?.parts.find(
    (part) => part.source === MANAGER_SOURCE,
  );
  const managerAppraisal: ManagerAppraisalPart =
    scoring.parts === null
      ? { state: "unknown" }
      : managerSource
        ? { state: "has", label: managerPart?.name ?? managerSource.label }
        : { state: "none" };

  return (
    <>
      <PageHeader
        title="Appraisal scoring"
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
        meta={
          sourceNote(scoring.source === "api") && (
            <Badge tone="warning" size="sm" dot>
              {sourceNote(scoring.source === "api")}
            </Badge>
          )
        }
      />

      <PageBody className="flex flex-col gap-6">
        <Tabs items={TAB_ITEMS} value={tab} onChange={changeTab}>
          <div hidden={tab !== "weights"} className="flex flex-col gap-6">
            <PartsTab scoring={scoring} structure={structure} />
          </div>
          {/* Mounted only while its tab is the open one: the framework is not
              read for somebody who came for the weights, and the page's other
              tests, which stub the store in part, never reach it. */}
          {tab === "sections" && (
            <div className="flex flex-col gap-6">
              <SectionsPanel
                connected={scoring.source === "api"}
                onChanged={structure.reload}
              />
            </div>
          )}
          {/* Mounted only while open, like Sections: the departments are not read for somebody who
              came for the weights, and a department's page is a new form each time one is opened. */}
          {tab === "departments" && (
            <div className="flex flex-col gap-6">
              <DepartmentsPanel connected={scoring.source === "api"} />
            </div>
          )}
          {/* Mounted only while open, like Departments: the settings are read from their own route and
              not for somebody who came for the weights. */}
          {tab === "appraisers" && (
            <div className="flex flex-col gap-6">
              <AppraisersPanel connected={scoring.source === "api"} />
            </div>
          )}
          <div hidden={tab !== "marks"} className="flex flex-col gap-6">
            {/* One card: the switch first, because it decides whether the names
                below are ever offered on a form, and then the names. */}
            <Card className="divide-y divide-line">
              <OverallMarkCard
                connected={scoring.source === "api"}
                onChanged={scoring.reload}
                managerAppraisal={managerAppraisal}
              />
              {scale}
            </Card>
          </div>
          <div hidden={tab !== "records"} className="flex flex-col gap-6">
            {/* One card: how long to keep work, and the two switches under it.
                A switch that needs Projects is not drawn without it. */}
            <Card className="divide-y divide-line">
              <WorkRecordCard connected={scoring.source === "api"} />
              <WorkInAnswersCard connected={scoring.source === "api"} />
              <WorkAssistsCard connected={scoring.source === "api"} />
              <ReviewRoundsCard connected={scoring.source === "api"} />
            </Card>
          </div>
        </Tabs>
      </PageBody>
    </>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * The Parts of the score tab: the company's scoring structure where the server has one, and the
 * list of parts as it always was where it does not.
 *
 * ## Three states, none of them "empty"
 *
 * A server that predates the structure answers its read with a 404 (`predates`), and so does no
 * server at all (demo): both show the parts list, which says what it always said. While the read is
 * on its way, and when it failed, the tab says so (`LoadState`) and draws no weight, because a
 * weight that is not there is not 0.
 *
 * ## What is shown while a save is read back
 *
 * Saving asks for the structure again, and a read in flight has no answer, so the editor would be
 * swapped for a loading screen under somebody who has just pressed Save. The save's own answer is
 * the new structure, so it is shown until the fresh read arrives, and the last complete one before
 * any answer has.
 */
function PartsTab({
  scoring,
  structure,
}: {
  scoring: ReturnType<typeof useScoringParts>;
  structure: ReturnType<typeof useScoringStructure>;
}) {
  const canManage = useCan("MANAGE_SETTINGS");
  /* What counts towards the score, read for somebody who may manage settings (the server's gate). The
     card below the editor draws it, and the editor leaves a saved warning to the card while the card
     is showing it, so the same sentence is not said twice. */
  const preview = useScoringPreview(canManage);
  const fresh = structure.structure;
  const held = useHeld(fresh, fresh !== null);
  /* What a save answered, and the read it was made over. It stands in only while no read has
     arrived since: the moment a fresh one does, `held` is a different structure and this no longer
     applies, so a later read (another tab's switch, another person's save) is never covered by an
     older answer. */
  const [saved, setSaved] = useState<{
    over: Structure | null;
    answer: Structure;
  } | null>(null);
  const shown =
    fresh ?? (saved !== null && saved.over === held ? saved.answer : held);
  const { save, reload } = structure;
  const saveBody = useCallback(
    async (body: Parameters<typeof save>[0]) => {
      const answer = await save(body);
      setSaved({ over: held, answer: fromWire(answer) });
      /* The parts the overall-mark card reads follow the structure. */
      scoring.reload();
      /* A save moves what counts, so the preview beside it is read again. */
      preview.reload();
      return answer;
    },
    [save, scoring, held, preview],
  );

  if (structure.predates || structure.source === "demo")
    return <PartsPanel scoring={scoring} />;

  return (
    <LoadState
      loading={structure.loading}
      error={structure.error}
      hasData={shown !== null}
      subject="the scoring structure"
      onRetry={reload}
      skeleton="list"
    >
      {shown && (
        <div className="flex flex-col gap-6">
          <StructureEditor
            structure={shown}
            editable={canManage && shown.editable && structure.editable}
            readOnlyReason={READ_ONLY_MANY}
            checkBody={structure.check}
            saveBody={saveBody}
            quietWhenSaved={preview.preview !== null}
          />
          {/* Beside the weights, for whoever may change them: what counts under each appraisal. */}
          <ScoringPreviewCard result={preview} />
        </div>
      )}
    </LoadState>
  );
}

/* -------------------------------------------------------------------------- */

function PartsPanel({
  scoring,
}: {
  scoring: ReturnType<typeof useScoringParts>;
}) {
  const {
    parts: view,
    loading,
    error,
    editable,
    refusal,
    add,
    update,
    remove,
    reload,
  } = scoring;
  const canManage = useCan("MANAGE_SETTINGS");
  const manage = canManage && editable;
  const toast = useToast();
  /* Read for one thing: the API's sentence about what weighting the Manager
     appraisal part does, which the parts read does not carry. It is about the
     saved set, so it is read again after every write below. Nothing here writes
     a sentence about it. */
  const {
    weights,
    reload: reloadWeights,
    save: saveWeights,
  } = useScoringWeights();

  const [draft, setDraft] = useState<Draft | null>(null);
  /* The weights editor: open or not, and what was typed over the saved weights,
     by part id. A diff, so a part the list gains while it is open (the one just
     added) comes in at its saved 0. */
  const [weighing, setWeighing] = useState<Record<string, string> | null>(null);
  const [savingWeights, setSavingWeights] = useState(false);
  /* The list blanks while it is read again after a write, and the editor must
     not close under the person, so it is drawn from the last complete list. */
  const held = useHeld(view, view !== null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<ApiScoringPart | null>(null);
  const [removing, setRemoving] = useState(false);

  /* Nothing is known until the parts have answered, and a failed read is not an
     empty list: both are `LoadState`'s to say, below, so a count, "No parts yet"
     and the Add button are never drawn under a failure or before an answer. */
  const free = view?.sources.filter((source) => source.usedBy === null) ?? [];
  /* Under the three appraisals where the server groups them, flat where it does
     not (or has placed no part): which part is under which is the server's. */
  const sections = view
    ? groupByAppraisal(view.parts, {
        componentOf: (part) => part.source,
        appraisalOf: (part) => part.appraisal,
        groups: view.appraisals,
      })
    : null;

  const onSave = async () => {
    if (!draft || draft.source === "") return;
    setSaving(true);
    const body = {
      name: draft.name.trim(),
      source: draft.source,
      description:
        draft.description.trim() === "" ? null : draft.description.trim(),
    };
    try {
      if (draft.id === null) {
        /* At 0%, so the weights still add up to 100%. Its share is given in
           the weights editor, which opens next. */
        await add({ ...body, weightBp: 0 });
        reloadWeights();
        toast.push({
          tone: "success",
          title: `${body.name} added at 0%`,
          detail: "Set its weight next.",
        });
        setDraft(null);
        setWeighing({});
        return;
      } else {
        await update(draft.id, body);
        reloadWeights();
        toast.push({
          tone: "success",
          title: `${body.name} saved`,
          detail: NEXT_PERIOD,
        });
      }
      setDraft(null);
    } catch (caught) {
      toast.push({
        tone: "danger",
        title: "That did not save",
        detail:
          caught instanceof ApiError
            ? caught.message
            : "Something went wrong. Try again.",
      });
    } finally {
      setSaving(false);
    }
  };

  const onSaveWeights = async () => {
    if (!held || weighing === null) return;
    setSavingWeights(true);
    try {
      const saved = await saveWeights(weightSetOf(held, weighing));
      reload();
      const kept = saved.frozenCycles;
      toast.push({
        tone: "success",
        title: "Weights saved",
        detail:
          kept.length === 0
            ? NEXT_PERIOD
            : `${NEXT_PERIOD} ${kept.join(", ")} ${kept.length === 1 ? "keeps its" : "keep their"} old weights.`,
      });
      setWeighing(null);
    } catch (caught) {
      toast.push({
        tone: "danger",
        title: "The weights did not save",
        detail:
          caught instanceof ApiError
            ? caught.message
            : "Something went wrong. Try again.",
      });
    } finally {
      setSavingWeights(false);
    }
  };

  const onDelete = async () => {
    if (!deleting) return;
    /* A part that still counts is not deleted: the others would then add up
       to less than 100%. Its weight goes to them first, in the editor. */
    if (deleting.weightBp > 0) {
      setWeighing({ [deleting.id]: "0" });
      setDeleting(null);
      return;
    }
    setRemoving(true);
    try {
      await remove(deleting.id);
      reloadWeights();
      toast.push({
        tone: "success",
        title: `${deleting.name} deleted`,
        detail: "It no longer counts towards the score.",
      });
      setDeleting(null);
    } catch (caught) {
      toast.push({
        tone: "danger",
        title: "That did not delete",
        detail:
          caught instanceof ApiError
            ? caught.message
            : "Something went wrong. Try again.",
      });
    } finally {
      setRemoving(false);
    }
  };

  /* One part's row, the same in the flat list and under an appraisal. */
  const partRow = (part: ApiScoringPart) => (
    <li
      key={part.id}
      data-part={part.source}
      className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-4"
    >
      <div className="min-w-0 flex-1 basis-64">
        <p className="flex items-center gap-2 text-body-sm font-medium text-ink">
          {part.name}
          {/* What a part is read from, and what weighting it
                                costs, behind an icon on the part it is about:
                                the weight beside it says the state. */}
          {part.source === MANAGER_SOURCE && weights?.managerAppraisalNote && (
            <SavedWeightsNote moved={false} />
          )}
          {part.source === "SELF_ASSESSMENT" && (
            <InfoTooltip
              label="About self-assessment"
              text={`${view?.selfAssessmentNote ?? ""} Either way, a person's own answers are shown beside the manager's.`}
            />
          )}
        </p>
        <p className="text-meta text-muted">Scored from {part.sourceLabel}</p>
        {part.description && (
          <p className="mt-1 text-body-sm text-body">{part.description}</p>
        )}
      </div>
      <div className="flex items-center gap-3">
        <div className="text-right">
          <p className="tabular text-body-sm font-medium text-ink">
            {weightLabel(part.weightBp)}
          </p>
          {/* The share only where it differs from the
                                weight: "45%" over "45% of a mark" said one
                                thing twice (L14 / PERF-39). */}
          {part.weightBp > 0 && part.shareBp !== part.weightBp && (
            <p className="tabular text-meta text-muted">
              {`${weightLabel(part.shareBp)} of the score`}
            </p>
          )}
        </div>
        {manage && (
          <span className="flex gap-1">
            <IconButton
              label={`Edit ${part.name}`}
              size="sm"
              className="size-11 sm:size-8"
              onClick={() => setDraft(draftOf(part))}
            >
              <Pencil aria-hidden="true" className="size-4" />
            </IconButton>
            <IconButton
              label={`Delete ${part.name}`}
              size="sm"
              className="size-11 sm:size-8"
              onClick={() => setDeleting(part)}
            >
              <Trash2 aria-hidden="true" className="size-4" />
            </IconButton>
          </span>
        )}
      </div>
    </li>
  );

  const newPart = () =>
    setDraft({
      id: null,
      name: "",
      source: free[0]?.source ?? "",
      description: "",
    });

  return (
    <>
      {!editable && (
        <Callout tone="warning" title="You can't change these here">
          <p>{refusal}</p>
        </Callout>
      )}
      {editable && !canManage && (
        <p className="text-body-sm text-muted">{READ_ONLY_MANY}</p>
      )}

      <LoadState
        loading={loading}
        error={error}
        hasData={view !== null}
        subject="the scoring parts"
        onRetry={reload}
        skeleton="list"
      >
        {view && (
          <>
            <Card>
              {/* No heading: the tab says what this is. The figures are the
                  list, so there is no chart over it, and a total is only said
                  when it is not 100%. Add part is absent, not dimmed, when
                  every source already has a part. */}
              {view.parts.length > 0 &&
                (view.totalBp !== FULL_WEIGHT_BP || manage) && (
                  <div className="flex flex-wrap items-center justify-end gap-3 border-b border-line px-5 py-3">
                    {view.totalBp !== FULL_WEIGHT_BP && (
                      <span className="mr-auto">
                        <Total totalBp={view.totalBp} />
                      </span>
                    )}
                    {manage && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setWeighing({})}
                      >
                        <Scale aria-hidden="true" className="size-4" />
                        Edit weights
                      </Button>
                    )}
                    {manage && free.length > 0 && (
                      <Button variant="accent" size="sm" onClick={newPart}>
                        <Plus aria-hidden="true" className="size-4" />
                        Add part
                      </Button>
                    )}
                  </div>
                )}
              <CardBody className="flex flex-col gap-0 p-0">
                {/* Said on the page, not behind an icon: a set saved before the
                    100% rule still scores in proportion to its total, which
                    changes how every figure below it is to be read. */}
                {view.parts.length > 0 &&
                  weightTotalNote(view.totalBp, { canChange: manage }) && (
                    <p
                      role="status"
                      className="border-b border-line px-5 py-3 text-body-sm text-warning-text"
                    >
                      {weightTotalNote(view.totalBp, { canChange: manage })}
                    </p>
                  )}
                {view.parts.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      plain
                      title="No parts yet"
                      {...(manage && free.length > 0
                        ? {
                            action: (
                              <Button variant="accent" onClick={newPart}>
                                <Plus aria-hidden="true" className="size-4" />
                                Add a part
                              </Button>
                            ),
                          }
                        : {})}
                    />
                  </div>
                ) : sections ? (
                  <div className="divide-y divide-line">
                    {sections.map((section) => {
                      const headingId = `parts-appraisal-${section.appraisal.toLowerCase()}`;
                      return (
                        <section
                          key={section.appraisal}
                          aria-labelledby={headingId}
                        >
                          <AppraisalHeading
                            id={headingId}
                            label={section.label}
                            figure={groupFigure(section)}
                            level={3}
                            className="border-b border-line bg-sunken px-5 py-2.5"
                          />
                          <ul className="divide-y divide-line">
                            {section.items.map(partRow)}
                          </ul>
                        </section>
                      );
                    })}
                  </div>
                ) : (
                  <ul className="divide-y divide-line">
                    {view.parts.map(partRow)}
                  </ul>
                )}
              </CardBody>
            </Card>
          </>
        )}
      </LoadState>

      {weighing !== null && held && (
        <WeightsModal
          view={held}
          typed={weighing}
          saving={savingWeights}
          onChange={setWeighing}
          onClose={() => setWeighing(null)}
          onSave={() => void onSaveWeights()}
        />
      )}

      {draft && view && (
        <PartModal
          draft={draft}
          view={view}
          saving={saving}
          onChange={setDraft}
          onClose={() => setDraft(null)}
          onSave={() => void onSave()}
        />
      )}

      {deleting !== null && deleting.weightBp > 0 ? (
        <ConfirmDialog
          open
          onClose={() => setDeleting(null)}
          title={`Move ${deleting.name}'s weight first`}
          confirmLabel="Edit weights"
          body={
            <p>
              {deleting.name} counts for {weightLabel(deleting.weightBp)}. Set
              it to 0% and give its weight to the other parts, then delete it.
            </p>
          }
          onConfirm={() => void onDelete()}
        />
      ) : (
        <ConfirmDialog
          open={deleting !== null}
          onClose={() => setDeleting(null)}
          loading={removing}
          tone="danger"
          title={`Delete ${deleting?.name ?? "this part"}?`}
          confirmLabel="Delete part"
          body={
            <p>
              It goes from the next period you start. Periods already running
              keep it.
            </p>
          }
          onConfirm={() => void onDelete()}
        />
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */

function PartModal({
  draft,
  view,
  saving,
  onChange,
  onClose,
  onSave,
}: {
  draft: Draft;
  view: ApiScoringParts;
  saving: boolean;
  onChange: (next: Draft) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  /* A source is offered when it is free, or when it is this part's own. */
  const offered = view.sources.filter(
    (source) => source.usedBy === null || source.usedBy === draft.id,
  );
  const chosen = view.sources.find((source) => source.source === draft.source);
  const nameProblem = draft.name.trim() === "" ? "Give the part a name." : null;
  const ready = nameProblem === null && draft.source !== "";

  return (
    <Modal
      open
      onClose={onClose}
      title={draft.id === null ? "Add a part" : "Edit the part"}
      description={
        draft.id === null
          ? "It starts at 0%. Set its weight next."
          : NEXT_PERIOD
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={!ready}
            onClick={onSave}
          >
            {draft.id === null ? "Add part" : "Save"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field
          label="Name"
          {...(draft.name !== "" && nameProblem ? { error: nameProblem } : {})}
        >
          <Input
            value={draft.name}
            maxLength={60}
            placeholder="Delivery against objectives"
            onChange={(event) =>
              onChange({ ...draft, name: event.target.value })
            }
          />
        </Field>
        <Field
          label="Scored from"
          help={chosen?.description || "Where this part's score comes from."}
        >
          <Select
            value={draft.source}
            onChange={(event) =>
              onChange({
                ...draft,
                source: event.target.value as ScoreComponent,
              })
            }
          >
            {offered.map((source) => (
              <option key={source.source} value={source.source}>
                {source.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Description" optional help="Shown under the name.">
          <Textarea
            rows={3}
            maxLength={300}
            value={draft.description}
            onChange={(event) =>
              onChange({ ...draft, description: event.target.value })
            }
          />
        </Field>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * Every part's weight at once, and nothing saved until they add up to 100%.
 *
 * What is typed is held as text over the saved weights, by part id, so a
 * half-typed field is never rewritten under the person. The rule is said in
 * the API's own words for the appraiser weights ("These add up to 90%. Add
 * 10%."), beside the total, while the numbers can still be changed.
 */
function WeightsModal({
  view,
  typed,
  saving,
  onChange,
  onClose,
  onSave,
}: {
  view: ApiScoringParts;
  typed: Record<string, string>;
  saving: boolean;
  onChange: (next: Record<string, string>) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const textFor = (part: ApiScoringPart) => typed[part.id] ?? textOf(part);
  const rowProblems = view.parts.map((part) =>
    weightTextProblem(textFor(part)),
  );
  const rowsOk = rowProblems.every((problem) => problem === null);
  const totalBp = rowsOk
    ? view.parts.reduce((sum, part) => sum + toBp(textFor(part)), 0)
    : null;
  const problem =
    totalBp === null ? null : totalProblem([{ weightBp: totalBp }]);
  const ready = totalBp === FULL_WEIGHT_BP;
  const sections = groupByAppraisal(view.parts, {
    componentOf: (part) => part.source,
    appraisalOf: (part) => part.appraisal,
    groups: view.appraisals,
  });
  const field = (part: ApiScoringPart) => {
    const problem = rowProblems[view.parts.indexOf(part)];
    return (
      <Field
        key={part.id}
        label={part.name}
        {...(problem ? { error: problem } : {})}
      >
        <Input
          type="number"
          min={0}
          max={100}
          step={STEP}
          suffix="%"
          value={textFor(part)}
          onChange={(event) =>
            onChange({ ...typed, [part.id]: event.target.value })
          }
        />
      </Field>
    );
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit weights"
      description={`They must add up to 100%. ${NEXT_PERIOD}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={!ready}
            onClick={onSave}
          >
            Save weights
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {sections
          ? sections.map((section) => {
              const headingId = `weights-modal-${section.appraisal.toLowerCase()}`;
              return (
                <div
                  key={section.appraisal}
                  role="group"
                  aria-labelledby={headingId}
                  className="flex flex-col gap-4"
                >
                  {/* The plain sum of what is typed under this appraisal, said
                      to be that: the saved sums are the server's and these
                      weights are not saved yet. */}
                  <AppraisalHeading
                    id={headingId}
                    label={section.label}
                    figure={typedFigure(
                      section.items.map((part) => {
                        const text = textFor(part);
                        return weightTextProblem(text) === null
                          ? toBp(text)
                          : null;
                      }),
                    )}
                    level={3}
                  />
                  {section.items.map(field)}
                </div>
              );
            })
          : view.parts.map(field)}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <Total totalBp={totalBp ?? 0} />
          {problem && (
            <p role="status" className="text-body-sm text-warning-text">
              {problem}
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** The running total of the weights. */
function Total({ totalBp }: { totalBp: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className="text-meta text-muted">Total</span>
      <Badge
        tone={totalBp === FULL_WEIGHT_BP ? "neutral" : "warning"}
        size="md"
        dot
      >
        {weightLabel(totalBp)}
      </Badge>
    </span>
  );
}
