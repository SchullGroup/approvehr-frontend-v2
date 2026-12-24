"use client";

import { Disclosure } from "@/components/ui";
import { LoadState } from "@/components/ui/load-state";
import type {
  ApiHowAppraisal,
  ApiHowItWorks,
  ApiHowSection,
} from "@/lib/api/advanced-settings";
import { weightLabel } from "@/lib/api/performance";
import {
  HOW_FULL,
  HOW_RULES_HEADING,
  HOW_SUBJECT,
} from "@/lib/performance/advanced-settings-wording";
import { listOf } from "@/lib/performance/results";
import { APPRAISAL_WORDS } from "@/lib/performance/setup-structure";
import { appraisalWords } from "@/lib/performance/stage-words";
import { useHowItWorks } from "@/lib/store/advanced-settings";

/**
 * How a score is made: what counts and for how much, then the server's own sentences.
 *
 * ## What is drawn first
 *
 * Each appraisal that counts, its share, and what is under it. That is the whole answer for nearly
 * everybody, and it is only the names and weights that came with the explanation: no figure is worked
 * out here. What has no weight is named in one line, because a nought in a column reads as a score.
 *
 * ## The sentences are the server's
 *
 * The summary, each appraisal's sentences, each section's and subsection's and the rules sit behind
 * "Every rule, in full", in the server's words and order. No sentence is paraphrased: a paraphrase is
 * how a help page ends up describing arithmetic the code stopped doing. The one thing changed is the
 * spelling of "self-appraisal" (`appraisalWords`).
 *
 * ## Absent is not nothing
 *
 * A server that does not have the explanation draws nothing (the caller says what it had before), and
 * a read that failed says so with a retry.
 */
export function HowItWorksExplanation({
  data,
  managersOnly,
}: {
  data: ApiHowItWorks;
  /** The sections only people who lead others are rated on, by id, where the caller holds them. */
  managersOnly?: ReadonlySet<string>;
}) {
  const counted = data.appraisals.filter((one) => one.weightBp > 0);
  const parts = data.parts ?? [];
  const unscored = [
    ...counted.flatMap((one) =>
      one.sections.filter((section) => section.weightBp === 0),
    ),
    ...data.appraisals.filter((one) => one.weightBp === 0),
  ].map((one) => ("label" in one ? appraisalWords(one.label) : one.name));

  return (
    <div className="flex flex-col gap-4 text-body-sm text-body">
      {/* Each sentence already begins "Changed for this period", so there is no heading over them. A
          started period whose record does not say sends null, which is drawn as nothing: it is not
          "nothing was changed". */}
      {data.changed !== null && data.changed.length > 0 && (
        <ul className="flex flex-col gap-1 text-ink">
          {data.changed.map((sentence, index) => (
            <li key={`${String(index)}-${sentence}`}>
              {appraisalWords(sentence)}
            </li>
          ))}
        </ul>
      )}

      {counted.length > 0 && (
        <ul className="divide-y divide-line border-y border-line">
          {counted.map((appraisal) => (
            <Counted
              key={appraisal.appraisal}
              appraisal={appraisal}
              managersOnly={managersOnly}
            />
          ))}
        </ul>
      )}

      {/* A period scored before the three appraisals existed: the parts it was scored on. */}
      {parts.length > 0 && (
        <ul className="divide-y divide-line border-y border-line">
          {parts.map((part) => (
            <li
              key={part.label}
              className="flex items-baseline justify-between gap-4 py-3"
            >
              <span className="font-medium text-ink">
                {appraisalWords(part.label)}
              </span>
              <span className="tabular shrink-0">
                {weightLabel(part.weightBp)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {unscored.length > 0 && (
        <p className="text-muted">Read, but not scored: {listOf(unscored)}.</p>
      )}

      <Disclosure title={HOW_FULL} level={3} region={false}>
        <InFull data={data} />
      </Disclosure>
    </div>
  );
}

/** One appraisal that counts: its share of the score, and under it each section's share of the appraisal. */
function Counted({
  appraisal,
  managersOnly,
}: {
  appraisal: ApiHowAppraisal;
  managersOnly?: ReadonlySet<string> | undefined;
}) {
  const sections = appraisal.sections.filter(
    (section) => section.weightBp !== 0,
  );
  return (
    <li className="py-4">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="font-semibold text-ink">
          {appraisalWords(appraisal.label)}
        </h3>
        <span className="tabular shrink-0 font-semibold text-ink">
          {weightLabel(appraisal.weightBp)} of the score
        </span>
      </div>
      <p className="mt-0.5 text-muted">
        {APPRAISAL_WORDS[appraisal.appraisal]}
      </p>
      {sections.length > 0 && (
        <ul className="mt-3 flex flex-col gap-3 sm:pl-5">
          {sections.map((section) => (
            <li
              key={section.sectionId}
              className="flex items-baseline justify-between gap-4"
            >
              <div className="min-w-0">
                <p className="text-ink">{section.name}</p>
                {section.subsections.length > 0 && (
                  <p className="text-muted">
                    {section.subsections.map((sub) => sub.name).join(", ")}
                  </p>
                )}
                {managersOnly?.has(section.sectionId) && (
                  <p className="text-muted">Only for people who lead others.</p>
                )}
              </div>
              {typeof section.weightBp === "number" && (
                <span className="tabular shrink-0">
                  {weightLabel(section.weightBp)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function InFull({ data }: { data: ApiHowItWorks }) {
  return (
    <div className="flex max-w-2xl flex-col gap-5 text-body-sm text-body">
      <p className="text-ink">{appraisalWords(data.summary)}</p>
      {data.appraisals.map((appraisal) => (
        <AppraisalExplained key={appraisal.appraisal} appraisal={appraisal} />
      ))}
      {data.rules.length > 0 && (
        <div className="flex flex-col gap-1">
          <h4 className="text-body-sm font-semibold text-ink">
            {HOW_RULES_HEADING}
          </h4>
          <ul className="flex flex-col gap-1 pl-4">
            {data.rules.map((sentence, index) => (
              <li key={`${String(index)}-${sentence}`} className="list-disc">
                {appraisalWords(sentence)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function AppraisalExplained({ appraisal }: { appraisal: ApiHowAppraisal }) {
  return (
    <div className="flex flex-col gap-1">
      <h4 className="text-body-sm font-semibold text-ink">
        {appraisalWords(appraisal.label)}
      </h4>
      <Sentences of={appraisal.sentences} />
      {appraisal.sections.length > 0 && (
        <ul className="mt-2 flex flex-col gap-3">
          {appraisal.sections.map((section) => (
            <SectionExplained key={section.sectionId} section={section} />
          ))}
        </ul>
      )}
    </div>
  );
}

function SectionExplained({ section }: { section: ApiHowSection }) {
  return (
    <li className="flex flex-col gap-1">
      <p className="font-medium text-ink">{section.name}</p>
      <Sentences of={section.sentences} />
      {section.subsections.map((sub) => (
        <Sentences key={sub.competencyId} of={sub.sentences} />
      ))}
    </li>
  );
}

function Sentences({ of }: { of: readonly string[] }) {
  return of.map((sentence, index) => (
    <p key={`${String(index)}-${sentence}`}>{appraisalWords(sentence)}</p>
  ));
}

/**
 * The explanation for one period, or (with no id) for the company's saved settings, read when it is
 * mounted. A server without it draws nothing, so a screen that has its own words keeps them.
 */
export function HowItWorksPanel({
  cycleId,
  whenAbsent = null,
}: {
  cycleId: string | null;
  /** What to draw where the server has no explanation, so a tab is never left blank. */
  whenAbsent?: React.ReactNode;
}) {
  const { data, loading, error, absent, reload } = useHowItWorks(cycleId);
  if (absent) return <>{whenAbsent}</>;
  return (
    <LoadState
      loading={loading}
      error={error}
      hasData={data !== null}
      subject={HOW_SUBJECT}
      onRetry={reload}
      skeleton="list"
    >
      {data && <HowItWorksExplanation data={data} />}
    </LoadState>
  );
}
