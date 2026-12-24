"use client";

import { RotateCcw } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { AppraisalHeading } from "./appraisal-heading";
import { WeightsPie, sliceColour } from "./weights-pie";
import {
  SCORE_COMPONENT_ORDER,
  isLaterComponent,
  weightLabel,
  weightSetFromRows,
  type ApiAppraisalGroup,
  type ApiScoringWeights,
  type CycleWeights,
  type LaterComponent,
  type ScoreComponent,
  type WeightSet,
} from "@/lib/api/performance";
import {
  groupByAppraisal,
  groupFigure,
  typedFigure,
} from "@/lib/performance/appraisal-groups";

/**
 * How the mark is made up, chosen for one appraisal period.
 *
 * ## Whole percents, on purpose
 *
 * The weights in Settings take two decimal places, because a three-way
 * split of a company's own is a thing somebody types once. A period's weights
 * are chosen by whoever is setting the period up, in a hurry, so here a weight
 * is a whole number from 0 to 100, and what is sent is that number times 100.
 *
 * ## They add up to 100%
 *
 * A part's weight is its share of the score, so the weights add up to exactly
 * 100% here as in Settings (UAT 23 Nov, L14), and Save stays shut until they do.
 *
 * ## The value is what was typed
 *
 * `WeightText` holds text, so a half-typed field is not rewritten under the
 * person. Every figure derived from it is an integer number of basis points,
 * and nothing in here computes anybody's mark: the composite lives in the API.
 *
 * ## Only the company's parts have a row
 *
 * The rows are the parts the company wrote in Settings, under Appraisal
 * scoring, by their names there, and no others (`companyPartsOf`). A source the
 * company has no part for is still in the text, at the 0 the server holds for
 * it, so the whole set is sent, but it is not drawn, added up or checked.
 *
 * ## Under the three appraisals, where the server groups them
 *
 * Given the server's groups (`appraisals`), the rows sit under Results, Manager
 * appraisal and Self appraisal, in the server's order, each with the sum of its
 * weights. A saved set shows the server's sum; while a weight is being typed the
 * figure beside the name is the plain sum of what is typed in that group, and is
 * said to be (`as typed`). Which part is under which appraisal is the server's, and
 * a list with a part the server did not place is not grouped. Without the groups
 * (an older server) it is the flat list it always was.
 *
 * ## A part the server has not heard of has no row
 *
 * Manager appraisal is a `LaterComponent`: a server that predates it sends no
 * weight for it, so the text holds no key for it and there is no row, no total
 * and no rule about it. Drawing one would offer a weight the server drops, and
 * sending a 0 for it would write over one set somewhere newer.
 */

/** What is in each field, as typed. A later part is only there if the server spoke of it. */
export type WeightText = Record<
  Exclude<ScoreComponent, LaterComponent>,
  string
> &
  Partial<Record<LaterComponent, string>>;

/** The parts this text holds: every part there has always been, and a later one only when it is present. */
const partsOf = (
  held: Partial<Record<ScoreComponent, unknown>>,
): ScoreComponent[] =>
  SCORE_COMPONENT_ORDER.filter(
    (component) =>
      !isLaterComponent(component) || held[component] !== undefined,
  );

/**
 * The sources the company has a part for, from the Settings read. Every source
 * from an API that predates parts of the company's own (no `isPart`), and null
 * while the read has not arrived.
 */
export function companyPartsOf(
  settings: ApiScoringWeights | null,
): ScoreComponent[] | null {
  if (settings === null) return null;
  return settings.rows
    .filter((row) => row.isPart !== false)
    .map((row) => row.component);
}

/** Until Settings has been read, a source is named by itself: "Core competency". */
const sourceWords = (component: ScoreComponent): string => {
  const words = component.toLowerCase().replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The rows drawn: the parts held in the text, narrowed to `parts` when known. */
const shownOf = (
  text: Partial<Record<ScoreComponent, unknown>>,
  parts: readonly ScoreComponent[] | null | undefined,
): ScoreComponent[] =>
  partsOf(text).filter((component) => !parts || parts.includes(component));

/* Why a set cannot be saved. Not shown to anybody: the number box and the donut
   already say it (a whole number, and what is left to give out), and Save is only
   there once the set is valid. A caller reads whether there is a problem, no more. */
const ROW_RULE = "Each weight is a whole number from 0 to 100.";
const TOTAL_RULE = "The weights have to add up to 100%.";

/** Basis points to the text a field shows. 2500 becomes "25". */
export function weightsToText(weights: WeightSet): WeightText {
  return Object.fromEntries(
    partsOf(weights).map((component) => [
      component,
      String((weights[component] ?? 0) / 100),
    ]),
  ) as WeightText;
}

/** The typed set in basis points. Only meaningful once `periodWeightsProblem` is null. */
export function weightsFromText(text: WeightText): WeightSet {
  return Object.fromEntries(
    partsOf(text).map((component) => [
      component,
      Math.round(Number(text[component]) * 100),
    ]),
  ) as WeightSet;
}

/** A whole number from 0 to 100, and nothing else: no decimals, no blanks, no signs. */
function wholePercent(text: string): boolean {
  return /^\d{1,3}$/.test(text.trim()) && Number(text) <= 100;
}

/**
 * What stops this set being saved, or null: a row that is not a whole number
 * from 0 to 100, or a total other than 100%.
 */
export function periodWeightsProblem(
  text: WeightText,
  only?: readonly ScoreComponent[] | null,
): string | null {
  const parts = shownOf(text, only);
  if (!parts.every((c) => wholePercent(text[c] ?? ""))) {
    return ROW_RULE;
  }
  const total = parts.reduce((sum, c) => sum + Number(text[c]), 0);
  return total === 100 ? null : TOTAL_RULE;
}

/**
 * Whether what is typed differs from the company's own weights, for the parts
 * shown. The "use my company's weights" button is only worth having when it would
 * change something.
 */
export function weightsDifferFromCompany(
  value: WeightText,
  companyDefaults: ApiScoringWeights | null,
  only?: readonly ScoreComponent[] | null,
): boolean {
  if (companyDefaults === null) return false;
  const company = weightsToText(weightSetFromRows(companyDefaults.rows));
  return shownOf(value, only ?? null).some(
    (component) =>
      Number(value[component] ?? 0) !== Number(company[component] ?? 0),
  );
}

export function PeriodWeights({
  value,
  onChange,
  readOnly = false,
  companyDefaults,
  onUseDefaults,
  disabled = false,
  basis,
  parts: givenParts,
  appraisals,
  hint,
  hideReset = false,
}: {
  value: WeightText;
  onChange: (next: WeightText) => void;
  /** The period has started: the same rows, no fields. */
  readOnly?: boolean;
  /** Supplies the names, which parts there are, and what the reset goes back to. */
  companyDefaults: ApiScoringWeights | null;
  /**
   * The parts to list, when the period says (`CycleWeights.parts`). Otherwise
   * the company's parts from Settings.
   */
  parts?: readonly ScoreComponent[] | undefined;
  /**
   * The server's three appraisals with their sums, for this period's set or the
   * company's. Without it the parts are listed flat.
   */
  appraisals?: readonly ApiAppraisalGroup[] | undefined;
  /** Overrides the reset, for a caller that has to tell the server. */
  onUseDefaults?: () => void;
  disabled?: boolean;
  /**
   * Where a read-only set comes from. Only `frozen` was fixed at the start; a
   * period that started before snapshots existed reports `company` and moves
   * with the company's weights, so it must not be told it was fixed.
   */
  basis?: CycleWeights["basis"];
  /** A small info icon beside the heading, for the one explanation that is
   *  still needed (the manager-appraisal note). */
  hint?: React.ReactNode;
  /** The caller draws the reset button itself, beside its own Save. */
  hideReset?: boolean;
}) {
  const labelOf = (component: ScoreComponent) =>
    companyDefaults?.rows.find((row) => row.component === component)?.label ??
    sourceWords(component);

  const only = givenParts ?? companyPartsOf(companyDefaults);
  const parts = shownOf(value, only);
  /* The rules that apply, said once and out of the way: where each is true, on the
     row it is about, and for a started period where its weights come from, beside
     the heading. */
  const spreadNote = (component: ScoreComponent): string | null =>
    component === "TASKS"
      ? `If someone has no tasks linked to this period's objectives, the ${labelOf("TASKS")} share is spread over the other parts.`
      : component === "MANAGER_APPRAISAL"
        ? `If no appraiser has sent an overall rating for someone, the ${labelOf("MANAGER_APPRAISAL")} share is spread over the other parts.`
        : null;
  const basisNote = readOnly
    ? basis === "frozen"
      ? "Locked when this period started."
      : basis === "company"
        ? "Uses your company's weights as they are today."
        : null
    : null;
  const reset = () => {
    if (onUseDefaults) {
      onUseDefaults();
      return;
    }
    if (companyDefaults === null) return;
    /* A part the company's read does not carry is left out, not set to 0: the
       period's own text keeps the rows its server spoke of. */
    onChange(weightsToText(weightSetFromRows(companyDefaults.rows)));
  };

  /* The server's groups, or null where it sent none or placed no part: the flat
     list. The order within a group is the order the parts are listed in. */
  const sections = groupByAppraisal(parts, {
    componentOf: (component) => component,
    groups: appraisals,
  });

  const row = (component: ScoreComponent, index: number) => {
    const text = value[component] ?? "";
    const bad = !readOnly && !wholePercent(text);
    return (
      <div
        key={component}
        data-weight-row
        /* A figure that is only read stays on its label's line on a phone; one
           that is typed gets the width. */
        className={
          readOnly
            ? "flex items-start justify-between gap-3"
            : "grid gap-2 sm:grid-cols-[1fr_9rem] sm:items-start"
        }
      >
        {readOnly ? (
          <>
            <p className="flex items-center gap-2 text-body-sm text-ink">
              {labelOf(component)}
              <Spread id={`spread-${component}`} note={spreadNote(component)} />
            </p>
            <p className="tabular shrink-0 text-right text-body-sm font-medium text-ink">
              {weightLabel(Math.round(Number(text) * 100))}
            </p>
          </>
        ) : (
          <>
            <p className="flex items-center gap-2 text-body-sm text-ink sm:pt-2">
              <span aria-hidden="true" className="flex items-center gap-2">
                <Dot index={index} />
                {labelOf(component)}
              </span>
              <Spread id={`spread-${component}`} note={spreadNote(component)} />
            </p>
            <Field label={labelOf(component)} hideLabel>
              <Input
                type="number"
                min={0}
                max={100}
                step={1}
                inputMode="numeric"
                suffix="%"
                value={text}
                disabled={disabled}
                aria-invalid={bad || undefined}
                onChange={(event) => {
                  const next = event.target.value;
                  onChange({ ...value, [component]: next });
                }}
              />
            </Field>
          </>
        )}
      </div>
    );
  };

  return (
    <section className="flex flex-col gap-3" aria-labelledby="weights-heading">
      <h2
        id="weights-heading"
        className="flex items-center gap-2 border-b border-line pb-3 text-body-md font-semibold text-ink"
      >
        How the score is made up
        {hint}
        {basisNote && (
          <InfoTooltip
            id="weights-basis"
            label="Where these weights come from"
            text={basisNote}
          />
        )}
      </h2>
      {/* The donut shows what is left to give out while somebody is typing. On a
          period that has started the rows are the whole story. */}
      {!readOnly && (
        <WeightsPie
          fixed={false}
          slices={parts.map((component) => ({
            id: component,
            label: labelOf(component),
            percent: Math.max(0, Math.round(Number(value[component]) || 0)),
          }))}
        />
      )}

      {parts.length === 0 && (
        <p role="status" className="text-body-sm text-warning-text">
          No parts yet. Add them in Settings.
        </p>
      )}

      {sections ? (
        <div className="flex flex-col gap-5">
          {sections.map((section) => {
            const headingId = `weights-appraisal-${section.appraisal.toLowerCase()}`;
            /* Typed, while the weights can be changed; the server's sum once
               they are saved or fixed. A half-typed row claims no figure. */
            const figure = readOnly
              ? groupFigure(section)
              : typedFigure(
                  section.items.map((component) =>
                    wholePercent(value[component] ?? "")
                      ? Math.round(Number(value[component]) * 100)
                      : null,
                  ),
                );
            return (
              <div
                key={section.appraisal}
                role="group"
                aria-labelledby={headingId}
                className="flex flex-col gap-3"
              >
                <AppraisalHeading
                  id={headingId}
                  label={section.label}
                  figure={figure}
                  level={3}
                />
                {section.items.map((component) =>
                  row(component, parts.indexOf(component)),
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {parts.map((component, index) => row(component, index))}
        </div>
      )}

      {!readOnly &&
        !hideReset &&
        weightsDifferFromCompany(value, companyDefaults, only) && (
          <div>
            <Button
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={reset}
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              Use my company&apos;s weights
            </Button>
          </div>
        )}
    </section>
  );
}

/** What happens to a part's share when somebody has nothing for it, behind an icon on the row. */
function Spread({ id, note }: { id: string; note: string | null }) {
  if (!note) return null;
  return (
    <InfoTooltip id={id} label="How a missing part is handled" text={note} />
  );
}

function Dot({ index }: { index: number }) {
  return (
    <span
      aria-hidden="true"
      className="size-2.5 shrink-0 rounded-full"
      style={{ background: sliceColour(index) }}
    />
  );
}
