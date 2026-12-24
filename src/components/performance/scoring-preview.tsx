"use client";

import { AttentionMark, Card, Disclosure } from "@/components/ui";
import { LoadState } from "@/components/ui/load-state";
import type {
  ApiPreviewAppraisal,
  ApiPreviewItem,
  ApiPreviewQuestion,
  ApiPreviewSection,
  ApiScoringPreview,
} from "@/lib/api/performance";
import { weightLabel } from "@/lib/api/performance";
import { ANSWER_LABEL } from "@/lib/performance/question-groups";
import {
  NOT_COUNTED,
  NOT_COUNTED_HERE,
  OVERALL_RATING_WORDS,
  PREVIEW_INTRO,
  PREVIEW_NO_BASIS,
  PREVIEW_PART_LABEL,
  PREVIEW_SUBJECT,
  PREVIEW_TITLE,
  basisWords,
  previewWeight,
} from "@/lib/performance/scoring-preview-wording";
import { useScoringPreview } from "@/lib/store/performance";
import { appraisalWords } from "@/lib/performance/stage-words";

/**
 * What counts towards the score, per appraisal: which sections, which subsections, which scored
 * questions, and which overall ratings stand in for a whole level.
 *
 * ## The server writes the sentences
 *
 * A warning (an appraisal with a weight and nothing to work it out from) and the soft mark beside a
 * section (a weight and nothing scored under it) are the server's own words, drawn as they came: the
 * warning in plain red words beside the appraisal's row, never a banner and never behind an icon, and
 * the mark as the small ochre icon beside the section's name. What is written here is a label (a name,
 * a weight, a kind of answer) and never a claim about a figure.
 *
 * ## Absent is not nothing
 *
 * A reader who may not manage settings is not asked, a server that predates question scoring has no
 * preview, and a read that has not arrived says so: none of them is "nothing counts", and none draws a
 * warning. The read follows the saved structure (it is read again after a save), never a draft.
 */
export function ScoringPreviewCard({
  result,
}: {
  /** The read, owned by the screen that also decides what else to say about it (`useScoringPreview`). */
  result: ScoringPreviewRead;
}) {
  const { preview, loading, error, predates, reload } = result;
  /* A server that predates it has no preview, and a reader who is not asked has none: no card, and
     nothing said about it. */
  if (predates || (preview === null && !loading && error === null)) return null;
  return (
    <Card>
      <div className="border-b border-line px-5 py-3">
        <h3 className="text-body-sm font-semibold text-ink">{PREVIEW_TITLE}</h3>
        <p className="mt-0.5 text-body-sm text-muted">{PREVIEW_INTRO}</p>
      </div>
      <LoadState
        loading={loading}
        error={error}
        hasData={preview !== null}
        subject={PREVIEW_SUBJECT}
        onRetry={reload}
        skeleton="list"
      >
        {preview && <PreviewBody preview={preview} />}
      </LoadState>
    </Card>
  );
}

/** What `useScoringPreview` answers. */
export type ScoringPreviewRead = ReturnType<typeof useScoringPreview>;

/** The preview itself. Exported for the period's Advanced settings, which draws the same read. */
export function PreviewBody({ preview }: { preview: ApiScoringPreview }) {
  const basis = preview.basis ? basisWords(preview.basis.cycleName) : null;
  return (
    <div className="flex flex-col divide-y divide-line">
      <p className="px-5 py-2 text-meta text-muted">
        {basis ?? PREVIEW_NO_BASIS}
      </p>
      {preview.appraisals.map((appraisal) => (
        <AppraisalBlock key={appraisal.appraisal} appraisal={appraisal} />
      ))}
    </div>
  );
}

function AppraisalBlock({ appraisal }: { appraisal: ApiPreviewAppraisal }) {
  const off = appraisal.weightBp === 0;
  const name = appraisalWords(appraisal.label);
  /* An appraisal with no weight is not part of the score, so what is under it is not listed: a list
     of sections that are each "not counted" says the same thing a dozen times. */
  const hasInside =
    !off &&
    (appraisal.parts.length > 0 ||
      appraisal.overallRating ||
      appraisal.sections.length > 0);
  const weight = (
    <span className="tabular text-body-sm text-muted">
      {off ? NOT_COUNTED : weightLabel(appraisal.weightBp)}
    </span>
  );
  /* The server's sentence, in plain red words beside the row it is about. Under the heading and
     outside the panel: a closed list never hides it. */
  const warning =
    appraisal.warning !== null ? (
      <p role="status" className="px-5 pb-2 text-body-sm text-danger-text">
        {appraisalWords(appraisal.warning)}
      </p>
    ) : null;
  const header = "flex items-center justify-between gap-3 px-5 py-1.5";

  if (!hasInside) {
    return (
      <section aria-label={name}>
        <div className={header}>
          <h4 className="py-1.5 pl-7 text-body-sm font-semibold text-ink">
            {name}
          </h4>
          {weight}
        </div>
        {warning}
      </section>
    );
  }
  return (
    <section aria-label={name}>
      <Disclosure
        level={4}
        chevron="start"
        region={false}
        keepMounted
        defaultOpen
        title={<span className="text-body-sm font-semibold">{name}</span>}
        aside={weight}
        below={warning}
        className="rounded-none border-0"
        headerClassName={header}
        buttonClassName="items-center px-0 py-1.5 hover:bg-transparent"
        panelClassName="flex flex-col gap-2 border-t-0 py-0 pb-3 pl-12 pr-5 [&[hidden]]:hidden"
      >
        {appraisal.parts.length > 0 && (
          <ul className="flex flex-col gap-1">
            {appraisal.parts.map((part) => (
              <li
                key={part.kind}
                className="flex flex-wrap items-baseline gap-x-3 text-body-sm"
              >
                <span className="text-ink">
                  {PREVIEW_PART_LABEL[part.kind]}
                </span>
                <span className="tabular text-muted">
                  {part.weightBp > 0
                    ? weightLabel(part.weightBp)
                    : NOT_COUNTED_HERE}
                </span>
              </li>
            ))}
          </ul>
        )}
        {appraisal.overallRating && (
          <p className="text-body-sm text-muted">{OVERALL_RATING_WORDS}</p>
        )}
        {appraisal.sections.length > 0 && (
          <ul className="flex flex-col gap-3">
            {appraisal.sections.map((section) => (
              <SectionBlock key={section.sectionId} section={section} />
            ))}
          </ul>
        )}
      </Disclosure>
    </section>
  );
}

function SectionBlock({ section }: { section: ApiPreviewSection }) {
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex items-center gap-1.5 text-body-sm font-medium text-ink">
          {section.name}
          {/* The softer mark: it has a weight and nothing scored under it. The server's words. */}
          {section.mark !== null && <AttentionMark text={section.mark} />}
        </span>
        <span className="tabular text-body-sm text-muted">
          {section.weightBp > 0
            ? weightLabel(section.weightBp)
            : NOT_COUNTED_HERE}
        </span>
      </div>
      {/* What is under a section that is not counted here is not listed: it would read as counting. */}
      {section.weightBp > 0 && section.items.length > 0 && (
        <ul className="flex flex-col gap-2 pl-4">
          {section.items.map((item, index) => (
            <ItemBlock key={itemKey(item, index)} item={item} />
          ))}
        </ul>
      )}
    </li>
  );
}

function itemKey(item: ApiPreviewItem, index: number): string {
  if (item.kind === "OTHER_QUESTIONS") return `other-${String(index)}`;
  if (item.kind === "SECTION_OVERALL_RATING")
    return `section-${item.sectionId}`;
  return `${item.kind}-${item.competencyId}`;
}

function ItemBlock({ item }: { item: ApiPreviewItem }) {
  /* The whole section is worked out from one rating of its own. Its name is the heading above, so
     only what it is worked out from is said, and its questions are not listed: they are asked and
     read and not scored. */
  if (item.kind === "SECTION_OVERALL_RATING") {
    return <li className="text-body-sm text-muted">{OVERALL_RATING_WORDS}</li>;
  }
  if (item.kind === "SUBSECTION_RATING") {
    return (
      <li className="flex flex-wrap items-baseline gap-x-3 text-body-sm">
        <span className="text-ink">{item.name}</span>
        <span className="text-muted">{OVERALL_RATING_WORDS}</span>
      </li>
    );
  }
  const name = item.kind === "OTHER_QUESTIONS" ? OTHER_NAME : item.name;
  const weight = previewWeight(item.weightBp);
  return (
    <li className="flex flex-col gap-1 text-body-sm">
      <span className="flex flex-wrap items-baseline gap-x-3">
        <span className="text-ink">{name}</span>
        {weight !== null && (
          <span className="tabular text-muted">{weight}</span>
        )}
      </span>
      <QuestionList questions={item.questions} />
    </li>
  );
}

const OTHER_NAME = "Other questions";

function QuestionList({ questions }: { questions: ApiPreviewQuestion[] }) {
  if (questions.length === 0) return null;
  return (
    <ul className="flex flex-col gap-0.5 pl-4">
      {questions.map((question) => (
        <li
          key={question.questionId}
          className="flex flex-wrap items-baseline gap-x-2 text-meta"
        >
          <span className="min-w-0 break-words text-body">
            {question.prompt}
          </span>
          <span className="text-muted">
            {/* A written question here is rated: it counts through its rating, never its words. */}
            {question.kind === "TEXT"
              ? `${ANSWER_LABEL.TEXT}, rated`
              : ANSWER_LABEL[question.kind]}
          </span>
          {/* The server's words about how this one counts: who rates it, or that the manager's answer
              alone counts. Drawn as they came, on their own line. */}
          {question.note ? (
            <span className="basis-full break-words text-muted">
              {question.note}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
