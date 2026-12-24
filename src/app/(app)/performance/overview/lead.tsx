import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AttentionMark, ButtonLink } from "@/components/ui";
import { LedgerHead } from "@/components/ui/ledger";
import type { NextStep } from "./steps";

/** The one thing to do next, as the first thing on the page. */
export function Lead({ step }: { step: NextStep }) {
  return (
    <LedgerHead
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
    <ul className="divide-y divide-line border-y border-line">
      {steps.map((step) => {
        const facts = [step.about, ...step.facts].filter(Boolean).join(" · ");
        return (
          <li key={step.id} className="relative flex items-center gap-4 py-3">
            <div className="min-w-0 flex-1">
              <Link
                href={step.href}
                className="text-body-sm font-medium text-ink outline-none after:absolute after:inset-0 after:rounded-md hover:text-accent-text focus-visible:after:outline-2 focus-visible:after:outline-accent"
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
    </ul>
  );
}
