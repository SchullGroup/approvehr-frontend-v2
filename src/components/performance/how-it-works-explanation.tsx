"use client";

import { LoadState } from "@/components/ui/load-state";
import type {
  ApiHowAppraisal,
  ApiHowItWorks,
  ApiHowSection,
} from "@/lib/api/advanced-settings";
import { weightLabel } from "@/lib/api/performance";
import {
  HOW_RULES_HEADING,
  HOW_SUBJECT,
} from "@/lib/performance/advanced-settings-wording";
import { useHowItWorks } from "@/lib/store/advanced-settings";

/**
 * How a score is made, in the server's own sentences.
 *
 * ## Nothing here is worded by the browser
 *
 * The summary, each appraisal's sentences, each section's and subsection's, the rules and what a
 * period changed are the server's, drawn **verbatim** and in the server's order. What is written here
 * is a heading (a name and a weight that came with it) and the line that says which settings the
 * explanation is about, because the same sentence means something different for the company's saved
 * settings, a draft with its own changes, and a period that has started. No figure is worked out and
 * no sentence is paraphrased: a paraphrase is how a help page ends up describing arithmetic the code
 * stopped doing.
 *
 * ## Absent is not nothing
 *
 * A server that does not have the explanation draws nothing (the caller says what it had before), a
 * read that failed says so with a retry, and an appraisal with no sentences is still listed by name.
 */
export function HowItWorksExplanation({ data }: { data: ApiHowItWorks }) {
  return (
    <div className="flex max-w-2xl flex-col gap-5 text-body-sm text-body">
      <p className="text-ink">{data.summary}</p>

      {/* Each sentence already begins "Changed for this period", so there is no heading over them. A
          started period whose record does not say sends null, which is drawn as nothing: it is not
          "nothing was changed". */}
      {data.changed !== null && data.changed.length > 0 && (
        <ul className="flex flex-col gap-1 pl-4">
          {data.changed.map((sentence, index) => (
            <li key={`${String(index)}-${sentence}`} className="list-disc">
              {sentence}
            </li>
          ))}
        </ul>
      )}

      {/* A period scored before the three appraisals existed: the parts it was scored on. */}
      {data.parts !== undefined && data.parts.length > 0 && (
        <ul className="flex max-w-sm flex-col gap-1 text-ink">
          {data.parts.map((part) => (
            <li
              key={part.label}
              className="flex items-baseline justify-between gap-3"
            >
              <span>{part.label}</span>
              <span className="tabular font-medium">
                {weightLabel(part.weightBp)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <ul className="flex flex-col gap-5">
        {data.appraisals.map((appraisal) => (
          <AppraisalExplained key={appraisal.appraisal} appraisal={appraisal} />
        ))}
      </ul>

      {data.rules.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-body-sm font-semibold text-ink">
            {HOW_RULES_HEADING}
          </h3>
          <ul className="flex flex-col gap-1 pl-4">
            {data.rules.map((sentence, index) => (
              <li key={`${String(index)}-${sentence}`} className="list-disc">
                {sentence}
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
    <li className="flex flex-col gap-2">
      <h3 className="flex flex-wrap items-baseline gap-x-3 text-body-sm font-semibold text-ink">
        {appraisal.label}
        <span className="tabular font-normal text-muted">
          {weightLabel(appraisal.weightBp)}
        </span>
      </h3>
      {appraisal.sentences.map((sentence, index) => (
        <p key={`${String(index)}-${sentence}`}>{sentence}</p>
      ))}
      {appraisal.sections.length > 0 && (
        <ul className="flex flex-col gap-3 border-l border-line pl-3">
          {appraisal.sections.map((section) => (
            <SectionExplained key={section.sectionId} section={section} />
          ))}
        </ul>
      )}
    </li>
  );
}

function SectionExplained({ section }: { section: ApiHowSection }) {
  return (
    <li className="flex flex-col gap-1">
      <p className="font-medium text-ink">
        {section.name}
        {typeof section.weightBp === "number" && (
          <span className="tabular ml-2 font-normal text-muted">
            {weightLabel(section.weightBp)}
          </span>
        )}
      </p>
      {section.sentences.map((sentence, index) => (
        <p key={`${String(index)}-${sentence}`}>{sentence}</p>
      ))}
      {section.subsections.length > 0 && (
        <ul className="mt-1 flex flex-col gap-2 border-l border-line pl-3">
          {section.subsections.map((sub) => (
            <li key={sub.competencyId} className="flex flex-col gap-1">
              <p className="text-ink">{sub.name}</p>
              {sub.sentences.map((sentence, index) => (
                <p key={`${String(index)}-${sentence}`}>{sentence}</p>
              ))}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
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
