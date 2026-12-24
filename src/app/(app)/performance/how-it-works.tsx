"use client";

import { Layers } from "lucide-react";
import {
  Badge,
  Disclosure,
  EmptyState,
  Spinner,
  TextLink,
} from "@/components/ui";
import { weightLabel } from "@/lib/api/performance";
import {
  NO_FRAMEWORK_EXPLAINED,
  NO_FRAMEWORK_TITLE,
} from "@/lib/performance/framework-empty";
import { WEIGHTS_RULE } from "@/lib/performance/score-wording";
import { appraisalWords } from "@/lib/performance/stage-words";
import {
  useFramework,
  useScoringWeights,
  useSections,
} from "@/lib/store/performance";

/*
 * The words of How appraisals work, for a page somebody chooses to open.
 *
 * Every figure here is read, not written: the weights come from `GET /performance/scoring-weights` and
 * the groups from the framework. A paraphrase is how a help page ends up describing arithmetic the
 * code stopped doing, so the only sentences written here are the rules `scoring.ts` holds at every
 * weight.
 */

/** What happens in an appraisal, in the order it happens. */
export function FromStartToFinish() {
  return (
    <ol className="divide-y divide-line border-y border-line text-body-sm">
      <Step title="Objectives are agreed">
        Only the ones agreed before the result is known count towards a score.{" "}
        <TextLink href="/performance/kpis?tab=agree">
          See what is waiting to be agreed
        </TextLink>
      </Step>
      <Step title="The period opens">
        Everybody in it gets a form. How the score is made up is locked from
        here, so a later change never moves a score already given.
      </Step>
      <Step title="You write your self-appraisal">
        Tasks you finished in Projects are there to read beside your answers.
        They are not graded.
      </Step>
      <Step title="Your manager writes theirs">
        Your score comes together from what has been recorded. A part with
        nothing recorded is left out. It is never counted as zero.
      </Step>
      <Step title="The score is made final">
        You are told, and you acknowledge that you have read it. Acknowledging
        is not agreeing. Somebody who does not accept their rating tells HR.
      </Step>
    </ol>
  );
}

function Step({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="grid gap-x-8 gap-y-0.5 py-3 sm:grid-cols-[14rem_minmax(0,1fr)]">
      <h3 className="font-medium text-ink">{title}</h3>
      <p className="text-body">{children}</p>
    </li>
  );
}

/**
 * How the score is made up, for a server that has no explanation of its own: the shares it sent, and
 * the rules that hold whatever they are.
 */
export function HowItWorksBody() {
  const { weights, loading, source } = useScoringWeights();
  const rows = weights?.rows ?? [];
  const counted = rows.filter((row) => row.weightBp > 0);
  /* The company's name for the part, when this server has it. A server that
     predates it sends no row, and then nothing is said about it. */
  const managerPart = rows.find((row) => row.component === "MANAGER_APPRAISAL");

  if (loading) {
    return (
      <p className="flex items-center gap-2 text-body-sm text-muted">
        <Spinner size="sm" />
        Loading the weights
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4 text-body-sm text-body">
      <p>{WEIGHTS_RULE}</p>
      {counted.length > 0 && (
        <ul className="divide-y divide-line border-y border-line">
          {counted.map((row) => (
            <li
              key={row.component}
              className="flex items-baseline justify-between gap-4 py-3"
            >
              <span className="font-medium text-ink">
                {appraisalWords(row.label)}
              </span>
              <span className="tabular shrink-0">
                {weightLabel(row.weightBp)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {weights && (source === "demo" || weights.source === "default") && (
        <p className="text-muted">
          {source === "demo"
            ? "The standard shares. You can change them in settings."
            : "The standard shares. Nobody here has changed them."}
        </p>
      )}
      {weights?.selfAssessmentNote && (
        <p>{appraisalWords(weights.selfAssessmentNote)}</p>
      )}
      {weights?.managerAppraisalNote && (
        <p>{appraisalWords(weights.managerAppraisalNote)}</p>
      )}
      <p>
        Tasks done is part of the score only when the period gives it a weight.
        It comes from the tasks in Projects that are linked to the
        period&rsquo;s objectives: the ones finished, out of the ones finished
        or due by the end of the period. Someone with no linked tasks has that
        share spread over the other parts.
      </p>
      {managerPart && (
        <p>
          {managerPart.label} counts toward the score only when the period gives
          it a weight. It uses the overall rating each appraiser gave, weighted
          by their share when a person has more than one. In a period that
          weights it, a manager&rsquo;s form asks for an overall rating and
          needs one. Someone whose appraisers have sent none has that share
          spread over the other parts.
        </p>
      )}
      <p>
        Leadership is only rated for people who manage somebody. For everyone
        else it is left out, not marked low.
      </p>
    </div>
  );
}

/**
 * The four parts an appraisal is made of, as a closed reference section.
 *
 * Reference-shaped by Rule 5's own test: it is a whole framework, it does not
 * change between periods, and nobody has to act on it. The count is on the
 * closed line, because a section whose summary carries no count has to be opened
 * before anybody learns whether it mattered.
 */
export function FrameworkDisclosure() {
  return (
    <Disclosure
      title="What an appraisal is made of"
      hint="The groups of competencies your company has written."
      level={2}
    >
      <FrameworkBody />
    </Disclosure>
  );
}

function FrameworkBody() {
  const framework = useFramework();
  /* "Managers only" is the section's own flag, never its name: a company that renamed Leadership still
     has the flag, and one that points another section at managers should see it here too. */
  const { sections } = useSections();

  if (framework.loading) {
    return (
      <p className="flex items-center gap-2 text-body-sm text-muted">
        <Spinner size="sm" />
        Loading the framework
      </p>
    );
  }

  if (framework.groups.length === 0) {
    return (
      <EmptyState
        compact
        icon={<Layers aria-hidden="true" />}
        title={NO_FRAMEWORK_TITLE}
        description={NO_FRAMEWORK_EXPLAINED}
      />
    );
  }

  return (
    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
      {framework.groups.map((group) => (
        <div key={group.sectionName}>
          <p className="flex flex-wrap items-center gap-2 text-body-sm font-semibold text-ink">
            {group.sectionName}
            {sections.find((one) => one.id === group.sectionId)
              ?.managersOnly === true && (
              <Badge tone="neutral" size="sm">
                Managers only
              </Badge>
            )}
          </p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {group.competencies.map((competency) => (
              <li key={competency.id} className="text-body-sm text-body">
                {competency.name}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
