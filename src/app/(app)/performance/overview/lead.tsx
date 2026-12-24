import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AttentionMark, ButtonLink, Card } from "@/components/ui";
import { LedgerHead } from "@/components/ui/ledger";
import type { NextStep } from "./steps";

/** The large card a person's own page opens on: the one thing to do next, and how far along it is. */
export function LeadCard({
  progress,
  ...head
}: React.ComponentProps<typeof LedgerHead> & {
  progress?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-6 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6">
      <LedgerHead {...head} />
      {progress && <div className="border-t border-line pt-5">{progress}</div>}
    </div>
  );
}

export function Lead({
  step,
  progress,
}: {
  step: NextStep;
  progress?: React.ReactNode;
}) {
  return (
    <LeadCard
      progress={progress}
      title={step.about ?? "Next"}
      figure={
        <p className="text-h2 text-balance text-ink">
          {step.title}
          <AttentionMark text={step.blocked} className="ml-2" />
        </p>
      }
      {...(step.facts.length > 0
        ? { subline: step.facts.map((fact) => <span key={fact}>{fact}</span>) }
        : {})}
      action={
        <ButtonLink href={step.href} variant="accent">
          {step.action}
        </ButtonLink>
      }
    />
  );
}

/** The other things waiting, one quiet row each. The whole row opens it. */
export function StepRows({ steps }: { steps: readonly NextStep[] }) {
  return (
    <Card as="ul" className="divide-y divide-line">
      {steps.map((step) => {
        const facts = [step.about, ...step.facts].filter(Boolean).join(" · ");
        return (
          <li
            key={step.id}
            className="relative flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-sunken"
          >
            <div className="min-w-0 flex-1">
              <Link
                href={step.href}
                className="text-body-sm font-medium text-ink outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-2 focus-visible:after:outline-accent"
              >
                {step.title}
              </Link>
              <AttentionMark text={step.blocked} className="relative ml-1.5" />
              {facts && <p className="mt-0.5 text-meta text-muted">{facts}</p>}
            </div>
            <ChevronRight
              aria-hidden="true"
              className="size-4 shrink-0 text-faint"
            />
          </li>
        );
      })}
    </Card>
  );
}
