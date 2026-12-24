"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Button, ButtonLink, useToast } from "@/components/ui";
import type { ApiCycle, ApiNotifyObjectives } from "@/lib/api/performance";
import { actionMessage } from "@/lib/use-action";
import { cn } from "@/lib/cn";
import {
  askedLine,
  lastAskedLine,
  notSwitchedOn,
} from "@/lib/performance/notify-objectives";
import { appraisersStep } from "@/lib/performance/period-group";
import { periodWeightsLine } from "@/lib/performance/score-wording";
import type { useAppraiserTiers } from "@/lib/store/appraiser-tiers";
import { useCycleMutations, useKpis } from "@/lib/store/performance";
import type { AdvancedRead } from "./advanced-settings-dialog";

type ReadyAction = {
  label: string;
  href?: string;
  onClick?: () => void;
  loading?: boolean;
};

export type ReadyStep = {
  id: string;
  label: string;
  detail: string;
  done: boolean;
  /** Worth having, and nothing waits for it. */
  optional?: boolean;
  action: ReadyAction;
};

const many = (count: number, one: string, more: string) =>
  `${String(count)} ${count === 1 ? one : more}`;

/** What a period needs before it can start, and whether each is there. */
export function useReadySteps({
  period,
  covered,
  narrowed,
  tiers,
  advanced,
  openSettings,
  openAdvanced,
}: {
  /** Null while there is nothing to make ready: started, or not this reader's. */
  period: ApiCycle | null;
  /** How many people get a form, where that is known. */
  covered: number | null;
  /** Whether the period is limited to some of the company. */
  narrowed: boolean;
  tiers: ReturnType<typeof useAppraiserTiers>["map"];
  advanced: AdvancedRead;
  openSettings: () => void;
  openAdvanced: () => void;
}): { steps: ReadyStep[]; ready: boolean } {
  const periods = useCycleMutations();
  const toast = useToast();
  const company = useKpis("company", period !== null);
  const [asked, setAsked] = useState<Partial<ApiNotifyObjectives> | null>(null);
  const [asking, setAsking] = useState(false);
  const [askUnavailable, setAskUnavailable] = useState(false);
  if (period === null) return { steps: [], ready: false };

  const ask = async () => {
    setAsking(true);
    try {
      setAsked(await periods.notifyObjectives(period.id));
    } catch (error) {
      if (notSwitchedOn(error)) setAskUnavailable(true);
      else
        toast.push({
          title: "Nobody was asked",
          tone: "danger",
          detail: actionMessage(error, "that"),
        });
    } finally {
      setAsking(false);
    }
  };

  const share = Math.round((period.weights?.values.OBJECTIVES ?? 0) / 100);
  const set = company.goals.length;
  const here = company.goals.filter(
    (goal) => goal.reviewCycleId === period.id,
  ).length;
  const read = advanced.read;
  const steps: ReadyStep[] = [
    {
      id: "objectives",
      label: "Objectives",
      /* The API starts a period with none. They count towards the score only
         where the period says so, and then the step is one to do. */
      optional: share === 0,
      done: set > 0,
      detail:
        set === 0
          ? share > 0
            ? `${String(share)}% of the score, and nobody has set one yet`
            : "None set. They are not part of the score."
          : asked
            ? [askedLine(asked), lastAskedLine(asked)].filter(Boolean).join(" ")
            : `${here === 0 ? "None in this period yet" : `${String(here)} in this period`}, ${String(share)}% of the score`,
      action:
        set === 0
          ? {
              label: "Set company objectives",
              href: `/performance/kpis/new?period=${period.id}`,
            }
          : askUnavailable
            ? { label: "Open objectives", href: "/performance/kpis" }
            : {
                label: "Ask everyone to set theirs",
                onClick: () => void ask(),
                loading: asking,
              },
    },
    {
      id: "appraisers",
      label: "Who appraises whom",
      ...appraisersStep(
        covered,
        narrowed,
        tiers?.inUse === true
          ? (tiers.summary ?? "By tier, from the reporting line.")
          : "From the reporting line.",
      ),
      action:
        covered === 0
          ? { label: "Open settings", onClick: openSettings }
          : {
              label: "Review",
              href: `/performance/appraisers?period=${period.id}`,
            },
    },
    {
      id: "questions",
      label: "Questions",
      done: period.questionCount > 0,
      detail:
        period.questionCount > 0
          ? `${String(period.questionCount)} on the form`
          : "None yet",
      action: {
        label: period.questionCount > 0 ? "Change" : "Add questions",
        href: `/performance/periods/${period.id}/questions`,
      },
    },
    read !== null
      ? {
          id: "weights",
          label: "How the score is made up",
          /* The server's own word for what Start would refuse on this. */
          done: read.startRefusal === null,
          detail:
            read.startRefusal ??
            (read.overridden === 0
              ? "The company's settings"
              : `${many(read.overridden, "setting", "settings")} changed for this period`),
          action: { label: "Review", onClick: openAdvanced },
        }
      : {
          id: "weights",
          label: "How the score is made up",
          done: true,
          detail:
            periodWeightsLine(period.weights?.basis) ??
            "As set in this period's settings",
          action: { label: "Review", onClick: openSettings },
        },
  ];
  return {
    steps,
    ready: steps.every((step) => step.done || step.optional === true),
  };
}

/** The steps as a short list: the one to do next carries the button. */
export function PeriodReady({ steps }: { steps: readonly ReadyStep[] }) {
  const next = steps.find((step) => !step.done && !step.optional);
  return (
    <ul className="divide-y divide-line border-y border-line">
      {steps.map((step) => (
        <li
          key={step.id}
          {...(step === next ? { "aria-current": "step" as const } : {})}
          className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4"
        >
          <span
            aria-hidden="true"
            className={cn(
              "flex size-5 shrink-0 items-center justify-center rounded-full",
              step.done
                ? "bg-check text-well-ink"
                : step === next
                  ? "border-2 border-accent"
                  : "border border-line-strong",
            )}
          >
            {step.done && <Check className="size-3" strokeWidth={2.5} />}
          </span>
          <div className="min-w-0 flex-1 basis-48">
            <p className="text-body-sm font-medium text-ink">
              {step.label}
              <span className="sr-only">{step.done ? ", done" : ""}</span>
            </p>
            <p className="mt-0.5 text-body-sm text-muted">{step.detail}</p>
          </div>
          <StepButton action={step.action} main={step === next} />
        </li>
      ))}
    </ul>
  );
}

function StepButton({ action, main }: { action: ReadyAction; main: boolean }) {
  const variant = main ? "accent" : "outline";
  return action.href !== undefined ? (
    <ButtonLink href={action.href} variant={variant} size="sm">
      {action.label}
    </ButtonLink>
  ) : (
    <Button
      variant={variant}
      size="sm"
      loading={action.loading ?? false}
      onClick={action.onClick}
    >
      {action.label}
    </Button>
  );
}
