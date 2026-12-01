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
import {
  useFramework,
  useScoringWeights,
  useSections,
} from "@/lib/store/performance";

/**
 * The one place the product explains itself, closed by default.
 *
 * ## Why it exists
 *
 * A product owner read this module and could not work out how to create an
 * appraisal or where the periods were. Naming and paths carry most of that fix;
 * this carries the rest, because "objectives", "competencies" and "a weighted
 * composite" are three ideas somebody has to hold at once before the screens
 * make sense, and no button can teach them.
 *
 * `PARITY.md` Rule 4 says a sentence explaining *why* the product is doing
 * something should have been a button doing it. This is the exception the rule
 * implies rather than forbids: it explains what an appraisal **is**, not why the
 * software is behaving oddly, and it is behind a click so that nobody who
 * already knows has to read it. Rule 5's closed-by-default reference material,
 * exactly.
 *
 * ## Every figure here is read, not written
 *
 * The weights come from `GET /performance/scoring-weights` and the parts from
 * the seeded framework. Nothing on this panel is a paraphrase of the scoring
 * model — a paraphrase is how a help page ends up describing arithmetic the code
 * stopped doing two releases ago. The sentences that are not figures are the
 * rules `modules/performance/scoring.ts` enforces, in the order it enforces
 * them.
 *
 * Both hooks are inside components the `Disclosure` only mounts when it is
 * opened, so a reader who never opens this pays for no request.
 */
/*
 * `HowItWorks` — four bullets headed "How your appraisal works", rendered on
 * the performance landing — is deleted.
 *
 * It had already been trimmed from a seven-section explainer, then removed
 * from `now.tsx`, and was left **exported with no importers**: a second,
 * shorter account of the same thing, sitting in the file next to the long one,
 * waiting for somebody to mount it again. This codebase has paid for that
 * exact shape before — three sets of rating labels, zero importers between
 * them, and the one that actually rendered was the wrong one.
 *
 * Kene's instruction was to get it off the page: *"I think this is taking too
 * much space here… we shouldn't prioritise less important actions with so much
 * space."* It was already off; this is the copy of it that could come back.
 *
 * Everything it said is in `HowItWorksBody` below, at length, on
 * `/performance/how-it-works` — which is a page somebody chooses to open
 * rather than one they have to scroll past.
 */

export function HowItWorksBody() {
  const { weights, loading, source } = useScoringWeights();
  const rows = weights?.rows ?? [];
  const counted = rows.filter((row) => row.weightBp > 0);
  /* The company's name for the part, when this server has it. A server that
     predates it sends no row, and then nothing is said about it. */
  const managerPart = rows.find((row) => row.component === "MANAGER_APPRAISAL");

  return (
    <div className="flex max-w-2xl flex-col gap-5 text-body-sm leading-relaxed text-body">
      <div>
        <p className="text-body-sm font-semibold text-ink">
          An appraisal period is a stretch of time
        </p>
        <p className="mt-1">
          A half, a quarter, a probation. Starting one gives every employee a
          form and tells them it is open. Everything below happens inside it,
          and a person&rsquo;s score belongs to one period rather than to the
          year.
        </p>
      </div>

      <div>
        <p className="text-body-sm font-semibold text-ink">
          Objectives are what people aim at
        </p>
        <p className="mt-1">
          An aim with a number on it, filed against the period. It has to be{" "}
          <strong className="font-medium text-ink">agreed before</strong> the
          period it covers, on{" "}
          <TextLink href="/performance/kpis?tab=agree">
            To agree, on Objectives
          </TextLink>
          , and only agreed ones are ever scored. An objective agreed after the
          result is known is not an objective.
        </p>
      </div>

      <div>
        <p className="text-body-sm font-semibold text-ink">
          Competencies are how they work
        </p>
        <p className="mt-1">
          Judgement, communication, leading a team. The company writes its own
          groups of them and the competencies in each, and somebody records a
          level against each one, once per person per period. Leadership is only
          rated for people who manage somebody. For everyone else it is left
          out, not marked low.
        </p>
      </div>

      <div>
        <p className="text-body-sm font-semibold text-ink">
          Objectives and competencies make up the score
        </p>
        <p className="mt-1">{WEIGHTS_RULE}</p>

        {loading ? (
          <p className="mt-2 flex items-center gap-2 text-muted">
            <Spinner size="sm" />
            Loading the weights
          </p>
        ) : (
          <>
            <ul className="mt-2.5 flex flex-col gap-1.5">
              {counted.map((row) => (
                <li key={row.component} className="flex items-baseline gap-2">
                  <span className="tabular w-14 shrink-0 font-medium text-ink">
                    {weightLabel(row.weightBp)}
                  </span>
                  <span>{row.label}</span>
                </li>
              ))}
            </ul>
            {weights && (
              <p className="mt-2 text-meta text-muted">
                {source === "demo"
                  ? "The standard shares. You can change them in settings."
                  : weights.source === "default"
                    ? "The standard shares. Nobody here has changed them."
                    : "Your company set these."}{" "}
                <TextLink href="/settings/performance">
                  Change what each part is worth
                </TextLink>
              </p>
            )}
            {weights?.selfAssessmentNote && (
              <p className="mt-2">{weights.selfAssessmentNote}</p>
            )}
            {weights?.managerAppraisalNote && (
              <p className="mt-2">{weights.managerAppraisalNote}</p>
            )}
          </>
        )}
      </div>

      <div>
        <p className="text-body-sm font-semibold text-ink">
          Tasks done can count too
        </p>
        <p className="mt-1">
          Tasks done is part of the score only when the period gives it a
          weight. It comes from the tasks in Projects that are linked to the
          period&rsquo;s objectives: the ones finished, out of the ones finished
          or due by the end of the period. Someone with no linked tasks has that
          share spread over the other parts.
        </p>
      </div>

      {managerPart && (
        <div>
          <p className="text-body-sm font-semibold text-ink">
            {managerPart.label} can count too
          </p>
          <p className="mt-1">
            {managerPart.label} counts toward the score only when the period
            gives it a weight. It uses the overall rating each appraiser gave,
            weighted by their share when a person has more than one. In a period
            that weights it, a manager&rsquo;s form asks for an overall rating
            and needs one. Someone whose appraisers have sent none has that
            share spread over the other parts.
          </p>
        </div>
      )}

      <div>
        <p className="text-body-sm font-semibold text-ink">
          Finished project work shows up too
        </p>
        <p className="mt-1">
          When people finish tasks in Projects, those tasks appear in their
          reviews, whether or not a task is linked to an objective. Anybody who
          may can link a task to an objective, and then it also shows under that
          objective, so whoever reads the objective sees the work that went into
          it. Linking is optional. Finished tasks are there to read beside the
          answers. They are not graded and they do not change the score.
        </p>
      </div>

      <div>
        <p className="text-body-sm font-semibold text-ink">
          The shares are locked in when the period opens
        </p>
        <p className="mt-1">
          They are copied onto the period the moment it starts. Changing them
          later cannot change a score that has already been given, so a score
          from two years ago still adds up.
        </p>
      </div>

      <div>
        <p className="text-body-sm font-semibold text-ink">
          Nothing recorded is not the same as zero
        </p>
        <p className="mt-1">
          A part with nothing behind it (no agreed objective, no competency
          ratings, or leadership for someone who manages nobody) is left out of
          the score, and the other parts share its weight. The screens say which
          part was left out and for how many people.{" "}
          <span className="text-ink">
            &ldquo;Scored 0&rdquo; and &ldquo;nothing was recorded&rdquo; are
            different things to say about someone.
          </span>
        </p>
      </div>

      <div>
        <p className="text-body-sm font-semibold text-ink">
          Then the person is told, and replies
        </p>
        <p className="mt-1">
          The appraiser makes the rating final and the employee reads it, then
          acknowledges that they have seen it, which is recorded with a date.
          Acknowledging is not agreeing, and the screen says so before they do
          it. Somebody who does not accept their rating tells HR.
        </p>
      </div>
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
