"use client";

import { useState } from "react";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  LEDGER_TABLE,
  LoadState,
  Select,
  StatusLine,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
  Textarea,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { useOpened } from "@/components/payroll/use-opened";
import { AppraisalHeading } from "@/components/performance/appraisal-heading";
import { SavedWeightsNote } from "@/components/performance/saved-weights-note";
import { PageBody, PageHeader } from "@/components/portal/shell";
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
import { sourceNote } from "@/lib/demo";
import {
  groupByAppraisal,
  groupFigure,
  typedFigure,
} from "@/lib/performance/appraisal-groups";
import { useCan } from "@/lib/permissions";
import { useScoringParts, useScoringWeights } from "@/lib/store/performance";
import { useHeld } from "@/lib/use-held";
import { actionMessage } from "@/lib/use-action";
import { PageMenu, RowMenu } from "../../people/attendance/page-menu";
import { SettingDialog } from "./setting-dialog";
import { NEXT_PERIOD, READ_ONLY_MANY } from "./setting-copy";
import { SCORING_CRUMBS } from "./places";

/** The source the appraisers' overall mark is scored from. */
const MANAGER_SOURCE: ScoreComponent = "MANAGER_APPRAISAL";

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

/** A part's saved weight as the text its field starts with. 2500 becomes "25". */
const textOf = (part: ApiScoringPart): string => String(part.weightBp / 100);

/**
 * The whole set the weights form sends: each part's typed weight under its source, 0
 * for a source with no part, and Manager appraisal only where the server lists it (a
 * server that predates it drops the key, and a 0 sent to one that has it would write
 * over a weight). The API skips a 0 for a source the company has no part for, so this
 * never brings a deleted part back.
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

/**
 * The parts of the score as a list the company writes, for a server that has no
 * scoring structure (`parts-page.tsx` is the page where there is one).
 *
 * Each part has the company's own name, a description, a weight and the source its
 * mark is scored from. Each source backs one part at most, so a source another part
 * uses is not offered. Nothing here computes anybody's mark.
 *
 * ## The weights add up to 100%, and nothing else is saved (L14)
 *
 * Parts are saved one at a time, and a total cannot be checked one part at a time. So
 * a weight is never changed in a part's own form: a new part starts at 0%, the weights
 * are changed together, and a part that still counts for something is not deleted
 * until its weight has gone to the others.
 */
export function PartsList() {
  const scoring = useScoringParts();
  const { parts: view, editable, reload } = scoring;
  const manage = useCan("MANAGE_SETTINGS") && editable;
  /* The API's sentence about what weighting the Manager appraisal part does, which
     the parts read does not carry. It is about the saved set, so it is read again
     after every write below. */
  const {
    weights,
    reload: reloadNote,
    save: saveWeights,
  } = useScoringWeights();

  const naming = useOpened<ApiScoringPart | null>();
  const [isNaming, setIsNaming] = useState(false);
  /* What was typed over the saved weights to start with, by part id. */
  const weighing = useOpened<Record<string, string>>();
  const [deleting, setDeleting] = useState<ApiScoringPart | null>(null);
  const [removing, setRemoving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  /* The list blanks while it is read again after a write, and a form open over it
     must not close under the person. */
  const held = useHeld(view, view !== null);

  const free = view?.sources.filter((source) => source.usedBy === null) ?? [];
  const demo = sourceNote(scoring.source === "api");
  const canAdd = manage && free.length > 0;
  const add = () => {
    setIsNaming(true);
    naming.show(null);
  };

  const remove = async (part: ApiScoringPart) => {
    /* A part that still counts is not deleted: its weight goes to the others first. */
    if (part.weightBp > 0) {
      setDeleting(null);
      weighing.show({ [part.id]: "0" });
      return;
    }
    setRemoving(true);
    setRefused(null);
    try {
      await scoring.remove(part.id);
      reloadNote();
      setDeleting(null);
    } catch (caught) {
      setRefused(actionMessage(caught, "that part"));
    } finally {
      setRemoving(false);
    }
  };

  const groups = view
    ? (groupByAppraisal(view.parts, {
        componentOf: (part) => part.source,
        appraisalOf: (part) => part.appraisal,
        groups: view.appraisals,
      }) ?? null)
    : null;

  const row = (part: ApiScoringPart) => (
    <TR key={part.id} data-part={part.source}>
      <TD className="text-ink">
        <span className="flex items-center gap-2 font-medium">
          {part.name}
          {part.source === MANAGER_SOURCE && weights?.managerAppraisalNote && (
            <SavedWeightsNote moved={false} />
          )}
          {part.source === "SELF_ASSESSMENT" && (
            <InfoTooltip
              label="About self-assessment"
              text={`${view?.selfAssessmentNote ?? ""} Either way, a person's own answers are shown beside the manager's.`}
            />
          )}
        </span>
        <span className="block text-muted sm:hidden">
          Scored from {part.sourceLabel}
        </span>
        {part.description && (
          <span className="block text-muted">{part.description}</span>
        )}
      </TD>
      <TD className="max-sm:hidden">{part.sourceLabel}</TD>
      <TD align="right" className="tabular">
        <span className="block font-medium text-ink">
          {weightLabel(part.weightBp)}
        </span>
        {/* The share only where it differs from the weight. */}
        {part.weightBp > 0 && part.shareBp !== part.weightBp && (
          <span className="block text-muted">
            {`${weightLabel(part.shareBp)} of the score`}
          </span>
        )}
      </TD>
      {manage && (
        <TD align="right" className="w-12">
          <RowMenu
            label={`More for ${part.name}`}
            items={[
              {
                label: "Edit",
                onSelect: () => {
                  setIsNaming(true);
                  naming.show(part);
                },
              },
              "separator",
              {
                label: "Delete",
                tone: "danger",
                onSelect: () => {
                  setRefused(null);
                  setDeleting(part);
                },
              },
            ]}
          />
        </TD>
      )}
    </TR>
  );

  const off =
    view !== null && view.parts.length > 0 && view.totalBp !== FULL_WEIGHT_BP;

  return (
    <>
      <PageHeader
        title="Parts of the score"
        breadcrumb={SCORING_CRUMBS}
        meta={
          demo && (
            <Badge tone="warning" size="sm" dot>
              {demo}
            </Badge>
          )
        }
        action={
          manage && !scoring.error && view && view.parts.length > 0 ? (
            <>
              <Button variant="accent" onClick={() => weighing.show({})}>
                Change the weights
              </Button>
              <PageMenu
                label="More for the parts of the score"
                items={[
                  { label: "Add a part", onSelect: add, available: canAdd },
                ]}
              />
            </>
          ) : undefined
        }
      />
      <PageBody className="flex flex-col gap-6">
        {!editable && (
          <p className="text-body-sm text-muted">{scoring.refusal}</p>
        )}
        {editable && !manage && (
          <p className="text-body-sm text-muted">{READ_ONLY_MANY}</p>
        )}
        <LoadState
          loading={scoring.loading}
          error={scoring.error}
          hasData={view !== null}
          subject="the scoring parts"
          onRetry={reload}
          skeleton="list"
        >
          {view && view.parts.length === 0 && (
            <EmptyState
              plain
              title="No parts yet"
              {...(canAdd
                ? {
                    action: (
                      <Button variant="accent" onClick={add}>
                        Add a part
                      </Button>
                    ),
                  }
                : {})}
            />
          )}
          {view && view.parts.length > 0 && (
            <>
              {/* A set saved before the 100% rule still scores in proportion to its
                  total, which changes how every figure below is to be read. */}
              {off && (
                <div role="status" className="flex flex-col gap-1">
                  <StatusLine tone="waiting" className="text-ink">
                    Total {weightLabel(view.totalBp)}
                  </StatusLine>
                  <p className="text-body-sm text-muted">
                    {weightTotalNote(view.totalBp, { canChange: manage })}
                  </p>
                </div>
              )}
              <TableWrap
                caption="The parts of the score"
                className={LEDGER_TABLE}
              >
                <THead>
                  <TH>Part</TH>
                  <TH className="max-sm:hidden">Scored from</TH>
                  <TH align="right">Weight</TH>
                  {manage && <TH />}
                </THead>
                {groups ? (
                  groups.map((group) => {
                    const id = `parts-appraisal-${group.appraisal.toLowerCase()}`;
                    return (
                      <tbody
                        key={group.appraisal}
                        aria-labelledby={id}
                        className="divide-y divide-line"
                      >
                        <TR>
                          <TD colSpan={manage ? 4 : 3} className="pt-6">
                            <AppraisalHeading
                              id={id}
                              label={group.label}
                              figure={groupFigure(group)}
                              level={3}
                            />
                          </TD>
                        </TR>
                        {group.items.map(row)}
                      </tbody>
                    );
                  })
                ) : (
                  <TBody>{view.parts.map(row)}</TBody>
                )}
              </TableWrap>
            </>
          )}
        </LoadState>
      </PageBody>

      {isNaming && held && (
        <PartDialog
          key={naming.key}
          open={naming.open}
          part={naming.about}
          view={held}
          onClose={naming.close}
          onSave={async (body) => {
            if (naming.about === null) {
              /* At 0%, so the weights still add up to 100%. Its share is given in
                 the weights form, which opens next. */
              await scoring.add({ ...body, weightBp: 0 });
              reloadNote();
              weighing.show({});
              return;
            }
            await scoring.update(naming.about.id, body);
            reloadNote();
          }}
        />
      )}

      {weighing.about && held && (
        <WeightsDialog
          key={weighing.key}
          open={weighing.open}
          view={held}
          start={weighing.about}
          onClose={weighing.close}
          onSave={async (set) => {
            await saveWeights(set);
            reload();
          }}
        />
      )}

      {deleting !== null && deleting.weightBp > 0 ? (
        <ConfirmDialog
          open
          onClose={() => setDeleting(null)}
          title={`Move ${deleting.name}'s weight first`}
          tone="primary"
          confirmLabel="Change the weights"
          body={
            <p>
              {deleting.name} counts for {weightLabel(deleting.weightBp)}. Set
              it to 0% and give its weight to the other parts, then delete it.
            </p>
          }
          onConfirm={() => void remove(deleting)}
        />
      ) : (
        <ConfirmDialog
          open={deleting !== null}
          onClose={() => setDeleting(null)}
          loading={removing}
          tone="danger"
          title={`Delete ${deleting?.name ?? "this part"}?`}
          confirmLabel="Delete part"
          notice={refused}
          body={
            <p>
              It goes from the next period you start. Periods already running
              keep it.
            </p>
          }
          onConfirm={() => deleting && void remove(deleting)}
        />
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */

type PartBody = {
  name: string;
  source: ScoreComponent;
  description: string | null;
};

function PartDialog({
  open,
  part,
  view,
  onClose,
  onSave,
}: {
  open: boolean;
  /** Null for a new one. */
  part: ApiScoringPart | null;
  view: ApiScoringParts;
  onClose: () => void;
  onSave: (body: PartBody) => Promise<unknown>;
}) {
  /* A source is offered when it is free, or when it is this part's own. */
  const offered = view.sources.filter(
    (source) => source.usedBy === null || source.usedBy === part?.id,
  );
  const [name, setName] = useState(part?.name ?? "");
  const [source, setSource] = useState<ScoreComponent | "">(
    part?.source ?? offered[0]?.source ?? "",
  );
  const [description, setDescription] = useState(part?.description ?? "");
  const [marked, setMarked] = useState(false);
  const chosen = offered.find((one) => one.source === source);
  const missing = name.trim() === "";

  return (
    <SettingDialog
      open={open}
      onClose={onClose}
      title={part === null ? "Add a part" : "Edit the part"}
      applies={
        part === null ? "It starts at 0%. Set its weight next." : NEXT_PERIOD
      }
      saveLabel={part === null ? "Add part" : "Save"}
      check={() => {
        setMarked(missing);
        return !missing && source !== "";
      }}
      save={() =>
        source === ""
          ? null
          : onSave({
              name: name.trim(),
              source,
              description:
                description.trim() === "" ? null : description.trim(),
            })
      }
    >
      <Field
        label="Name"
        {...(marked && missing ? { error: "Give the part a name." } : {})}
      >
        <Input
          value={name}
          maxLength={60}
          placeholder="Delivery against objectives"
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field
        label="Scored from"
        help={chosen?.description || "Where this part's score comes from."}
      >
        <Select
          value={source}
          onChange={(event) => setSource(event.target.value as ScoreComponent)}
        >
          {offered.map((one) => (
            <option key={one.source} value={one.source}>
              {one.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Description" optional help="Shown under the name.">
        <Textarea
          rows={3}
          maxLength={300}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>
    </SettingDialog>
  );
}

/**
 * Every part's weight at once, and nothing saved until they add up to 100%.
 *
 * What is typed is held as text, by part id, so a half-typed field is never rewritten
 * under the person. How far off the total is, is said in the API's own words while the
 * numbers can still be changed.
 */
function WeightsDialog({
  open,
  view,
  start,
  onClose,
  onSave,
}: {
  open: boolean;
  view: ApiScoringParts;
  start: Record<string, string>;
  onClose: () => void;
  onSave: (set: WeightSet) => Promise<unknown>;
}) {
  const [typed, setTyped] = useState(start);
  const textFor = (part: ApiScoringPart) => typed[part.id] ?? textOf(part);
  const bad = (part: ApiScoringPart) => weightTextProblem(textFor(part));
  const totalBp = view.parts.every((part) => bad(part) === null)
    ? view.parts.reduce((sum, part) => sum + toBp(textFor(part)), 0)
    : null;
  const problem =
    totalBp === null ? null : totalProblem([{ weightBp: totalBp }]);
  const groups = groupByAppraisal(view.parts, {
    componentOf: (part) => part.source,
    appraisalOf: (part) => part.appraisal,
    groups: view.appraisals,
  });
  const field = (part: ApiScoringPart) => {
    const wrong = bad(part);
    return (
      <Field
        key={part.id}
        label={part.name}
        {...(wrong ? { error: wrong } : {})}
      >
        <Input
          type="number"
          min={0}
          max={100}
          step={STEP}
          suffix="%"
          className="w-32"
          value={textFor(part)}
          onChange={(event) =>
            setTyped((was) => ({ ...was, [part.id]: event.target.value }))
          }
        />
      </Field>
    );
  };

  return (
    <SettingDialog
      open={open}
      onClose={onClose}
      title="Change the weights"
      applies={`${NEXT_PERIOD} One that is running keeps the weights it started with.`}
      saveLabel="Save weights"
      check={() => totalBp === FULL_WEIGHT_BP}
      save={() => onSave(weightSetOf(view, typed))}
    >
      {groups
        ? groups.map((group) => {
            const headingId = `weights-modal-${group.appraisal.toLowerCase()}`;
            return (
              <div
                key={group.appraisal}
                role="group"
                aria-labelledby={headingId}
                className="flex flex-col gap-4"
              >
                {/* The plain sum of what is typed under this appraisal, and not the
                    server's: these weights are not saved yet. */}
                <AppraisalHeading
                  id={headingId}
                  label={group.label}
                  figure={typedFigure(
                    group.items.map((part) =>
                      bad(part) === null ? toBp(textFor(part)) : null,
                    ),
                  )}
                  level={3}
                />
                {group.items.map(field)}
              </div>
            );
          })
        : view.parts.map(field)}
      <div
        role="status"
        className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-line pt-4 text-body-sm"
      >
        <span className="tabular font-medium text-ink">
          Total {totalBp === null ? "" : weightLabel(totalBp)}
        </span>
        {problem && <span className="text-ink">{problem}</span>}
      </div>
    </SettingDialog>
  );
}
