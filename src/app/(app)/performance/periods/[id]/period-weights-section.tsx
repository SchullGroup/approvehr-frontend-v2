"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Badge, Button, Card, CardBody, useToast } from "@/components/ui";
import {
  PeriodWeights,
  companyPartsOf,
  weightsDifferFromCompany,
  periodWeightsProblem,
  weightsFromText,
  weightsToText,
  type WeightText,
} from "@/components/performance/period-weights";
import { SavedWeightsNote } from "@/components/performance/saved-weights-note";
import { ApiError } from "@/lib/api/client";
import type { ApiCycle, CycleWeights } from "@/lib/api/performance";
import { weightLabel } from "@/lib/api/performance";
import {
  ADVANCED_BUTTON,
  SOURCE_COMPANY,
  SOURCE_PERIOD,
} from "@/lib/performance/advanced-settings-wording";
import type { AdvancedRead } from "./advanced-settings-dialog";
import { useCycleMutations, useScoringWeights } from "@/lib/store/performance";
import { useStructureOrigin } from "@/lib/store/structure-origin";

/**
 * How the mark is made up, on the period's own screen.
 *
 * Editable while the period is a draft, read-only from the moment it starts:
 * the weights are copied onto the period then, and a mark already awarded has
 * to keep explaining itself against the weights that produced it. The API
 * refuses a change after start with a 409, and its sentence is shown if it
 * ever arrives; the read-only view is so nobody gets as far as meeting it.
 *
 * Under the card, where the server sends one, is its own sentence about what
 * weighting the appraisers' overall mark does for **this period's** weights
 * (`ApiCycle.managerAppraisalNote`). It is about the saved weights, so a draft
 * somebody has typed over says so. Nothing here writes it.
 *
 * ## Three weights, and the way to the rest
 *
 * Where the server has the period's Advanced settings, this is only the three
 * appraisal weights as the period holds them, whose they are, and the button
 * that opens the popup where they are changed (with everything else a period
 * can change). The seven-part card below is the older model: it stays for a
 * server that does not have Advanced settings, for a started period scored on
 * the old maths (the popup has nothing to show for it, and these are the
 * weights it was locked with) and for a read that failed.
 */
export function PeriodWeightsSection({
  period,
  onChanged,
  advanced,
  onOpenAdvanced,
}: {
  period: ApiCycle;
  onChanged: () => void;
  advanced?: AdvancedRead | undefined;
  onOpenAdvanced?: (() => void) | undefined;
}) {
  const { weights: companyDefaults } = useScoringWeights();
  /* Read only for a draft: a period that has started shows the weights fixed onto it, whatever
     the company has done since. */
  const draft = period.stage === "DRAFT";
  const read = advanced?.read ?? null;
  const origin = useStructureOrigin(draft && read === null);

  if (read !== null && onOpenAdvanced)
    return <ThreeWeights read={read} onOpen={onOpenAdvanced} />;

  /* An API older than per-period weights sends none. There is nothing true to
     show, so the section is not there at all rather than crashing the page. */
  const weights = period.weights;
  if (!weights) return null;

  if (!draft) {
    return (
      <Card>
        <CardBody className="flex flex-col gap-3">
          <PeriodWeights
            readOnly
            basis={weights.basis}
            value={weightsToText(weights.values)}
            onChange={() => undefined}
            companyDefaults={companyDefaults}
            parts={weights.parts}
            appraisals={weights.appraisals}
            hint={
              period.managerAppraisalNote ? (
                <SavedWeightsNote moved={false} />
              ) : undefined
            }
          />
        </CardBody>
      </Card>
    );
  }

  /* Once the company has saved its own structure the server ignores a draft's own weights at
     Start, so the card would look saved and move no score. Only a clear "edited" hides it: still
     reading, a server that does not say and every other origin keep it as it was. */
  if (origin === "edited") return null;

  return (
    <Card>
      <CardBody>
        {/* Keyed by what the server holds, so a save or a reset replaces the
            typed text with the stored set instead of leaving it to drift. */}
        <DraftWeights
          key={JSON.stringify(weights.values)}
          period={period}
          weights={weights}
          companyDefaults={companyDefaults}
          onChanged={onChanged}
        />
      </CardBody>
    </Card>
  );
}

function DraftWeights({
  period,
  weights,
  companyDefaults,
  onChanged,
}: {
  period: ApiCycle;
  weights: CycleWeights;
  companyDefaults: ReturnType<typeof useScoringWeights>["weights"];
  onChanged: () => void;
}) {
  const periods = useCycleMutations();
  const toast = useToast();
  const stored = weightsToText(weights.values);
  const [value, setValue] = useState<WeightText>(stored);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const problem = periodWeightsProblem(
    value,
    weights.parts ?? companyPartsOf(companyDefaults),
  );
  const dirty = JSON.stringify(value) !== JSON.stringify(stored);

  const run = async (
    body: { weights: ReturnType<typeof weightsFromText> | null },
    done: string,
  ) => {
    setSaving(true);
    setError(null);
    try {
      await periods.updateCycle(period.id, body);
      /* Back to what the server holds. The component is keyed by those values,
         so it is only remounted when they change; when a reset lands on the
         same set, this is what clears the text typed over it. */
      if (body.weights === null) setValue(stored);
      onChanged();
      toast.push({ title: done, tone: "success" });
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not save that. Try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <PeriodWeights
        value={value}
        onChange={setValue}
        companyDefaults={companyDefaults}
        parts={weights.parts}
        appraisals={weights.appraisals}
        hint={
          period.managerAppraisalNote ? (
            <SavedWeightsNote moved={dirty} />
          ) : undefined
        }
        disabled={saving}
        hideReset
      />
      {error && (
        <p role="alert" className="text-body-sm text-danger-text">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {/* Only once something has changed and the set is valid: the donut says
            what is left to give out, so a Save that waits needs no reason. */}
        {dirty && problem === null && (
          <Button
            variant="accent"
            size="sm"
            loading={saving}
            onClick={() =>
              void run({ weights: weightsFromText(value) }, "Weights saved")
            }
          >
            Save the weights
          </Button>
        )}
        {/* Only when this period's weights are not the company's: otherwise there
            is nothing for it to change. */}
        {weightsDifferFromCompany(
          value,
          companyDefaults,
          weights.parts ?? companyPartsOf(companyDefaults),
        ) && (
          <Button
            variant="secondary"
            size="sm"
            disabled={saving}
            onClick={() =>
              void run({ weights: null }, "Using your company's weights")
            }
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            Use my company&apos;s weights
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * The three appraisal weights as the period holds them, and the button to change them. What it says
 * about whose they are is the server's (`source`): absent says nothing.
 */
function ThreeWeights({
  read,
  onOpen,
}: {
  read: NonNullable<AdvancedRead["read"]>;
  onOpen: () => void;
}) {
  const source = read.keys.find(
    (one) => one.key === "appraisalWeights",
  )?.source;
  return (
    <Card>
      <CardBody className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="min-w-0 flex-1 basis-48 text-body-sm font-semibold text-ink">
            How the score is made up
          </h3>
          {source === "PERIOD" ? (
            <Badge tone="accent" size="sm">
              {SOURCE_PERIOD}
            </Badge>
          ) : source === "COMPANY" ? (
            <Badge tone="neutral" size="sm">
              {SOURCE_COMPANY}
            </Badge>
          ) : null}
        </div>
        <ul className="flex flex-col gap-1 text-body-sm text-ink">
          {read.structure.appraisals.map((appraisal) => (
            <li
              key={appraisal.appraisal}
              className="flex items-baseline justify-between gap-3"
            >
              <span>{appraisal.label}</span>
              <span className="tabular font-medium">
                {weightLabel(appraisal.weightBp)}
              </span>
            </li>
          ))}
        </ul>
        <div>
          <Button variant="secondary" size="sm" onClick={onOpen}>
            {ADVANCED_BUTTON}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
