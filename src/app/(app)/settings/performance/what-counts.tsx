"use client";

import { LedgerSection, Modal, Button, StatusLine } from "@/components/ui";
import { SettingRow, SettingRows } from "@/components/settings/setting-rows";
import { useOpened } from "@/components/payroll/use-opened";
import {
  weightLabel,
  type ApiPreviewAppraisal,
  type ApiPreviewItem,
  type ApiPreviewQuestion,
  type ApiPreviewSection,
  type ApiScoringPreview,
} from "@/lib/api/performance";
import {
  NOT_COUNTED,
  NOT_COUNTED_HERE,
  OVERALL_RATING_WORDS,
  PREVIEW_NO_BASIS,
  PREVIEW_PART_LABEL,
  basisWords,
  previewWeight,
} from "@/lib/performance/scoring-preview-wording";
import { ANSWER_LABEL } from "@/lib/performance/question-groups";

/**
 * What the score is made of, read from the weights as saved and the questions that
 * count: each appraisal, the sections under it, and what is asked in each.
 *
 * The server writes the sentences. A warning (an appraisal with a weight and nothing
 * to work it out from) and the softer mark on a section (a weight and nothing scored
 * under it) are drawn in its words, beside what they are about. Nothing here is a
 * claim about a figure.
 */
export function WhatCounts({ preview }: { preview: ApiScoringPreview }) {
  const reading = useOpened<ApiPreviewSection>();
  return (
    <>
      <p className="-mb-2 text-body-sm text-muted">
        Each part&apos;s weight is its share of the score. What is inside a part
        adds up to 100% of that part.
      </p>
      {preview.appraisals.map((appraisal) => (
        <Appraisal
          key={appraisal.appraisal}
          appraisal={appraisal}
          onOpen={reading.show}
        />
      ))}
      <p className="text-body-sm text-muted">
        {preview.basis ? basisWords(preview.basis.cycleName) : PREVIEW_NO_BASIS}
      </p>
      {reading.about && (
        <Modal
          key={reading.key}
          open={reading.open}
          onClose={reading.close}
          title={`What counts in ${reading.about.name}`}
          footer={
            <Button variant="accent" onClick={reading.close}>
              Done
            </Button>
          }
        >
          <ul className="divide-y divide-line">
            {reading.about.items.map((item, index) => (
              <Item key={index} item={item} />
            ))}
          </ul>
        </Modal>
      )}
    </>
  );
}

function Appraisal({
  appraisal,
  onOpen,
}: {
  appraisal: ApiPreviewAppraisal;
  onOpen: (section: ApiPreviewSection) => void;
}) {
  const off = appraisal.weightBp === 0;
  return (
    <LedgerSection
      title={appraisal.label}
      action={
        <span
          className={
            off
              ? "text-body-sm text-muted"
              : "tabular text-body-md font-semibold text-ink"
          }
        >
          {off ? NOT_COUNTED : weightLabel(appraisal.weightBp)}
        </span>
      }
    >
      {appraisal.warning !== null && (
        <StatusLine tone="waiting" className="mb-3 whitespace-normal text-ink">
          {appraisal.warning}
        </StatusLine>
      )}
      {/* With no weight it is no part of the score, so what is under it is not
          listed: that would say "not counted" a dozen times. */}
      {!off && appraisal.overallRating && (
        <p className="border-y border-line py-3 text-body-sm text-body">
          {OVERALL_RATING_WORDS}
        </p>
      )}
      {!off && appraisal.parts.length + appraisal.sections.length > 0 && (
        <SettingRows>
          {appraisal.parts.map((part) => (
            <SettingRow
              key={part.kind}
              label={PREVIEW_PART_LABEL[part.kind]}
              value={
                part.weightBp > 0
                  ? weightLabel(part.weightBp)
                  : NOT_COUNTED_HERE
              }
            />
          ))}
          {appraisal.sections.map((section) => (
            <Section
              key={section.sectionId}
              section={section}
              onOpen={onOpen}
            />
          ))}
        </SettingRows>
      )}
    </LedgerSection>
  );
}

function Section({
  section,
  onOpen,
}: {
  section: ApiPreviewSection;
  onOpen: (section: ApiPreviewSection) => void;
}) {
  const counts = section.weightBp > 0;
  const [only] = section.items;
  const whole =
    section.items.length === 1 && only?.kind === "SECTION_OVERALL_RATING";
  return (
    <SettingRow
      label={section.name}
      /* What is under a section that is not counted here is not named: it would
         read as counting. */
      note={
        section.mark ??
        (!counts
          ? undefined
          : whole
            ? OVERALL_RATING_WORDS
            : section.items.map(itemName).join(", "))
      }
      value={counts ? weightLabel(section.weightBp) : NOT_COUNTED_HERE}
      onOpen={
        counts && section.items.length > 0 && !whole
          ? () => onOpen(section)
          : undefined
      }
    />
  );
}

const itemName = (item: ApiPreviewItem): string =>
  item.kind === "OTHER_QUESTIONS" ? "Other questions" : item.name;

function Item({ item }: { item: ApiPreviewItem }) {
  const weight = "weightBp" in item ? previewWeight(item.weightBp) : null;
  return (
    <li className="py-3 text-body-sm first:pt-0">
      <div className="flex items-baseline justify-between gap-4">
        <span className="font-medium text-ink">{itemName(item)}</span>
        {weight !== null && <span className="tabular text-body">{weight}</span>}
      </div>
      {"questions" in item ? (
        <Questions questions={item.questions} />
      ) : (
        <p className="mt-0.5 text-muted">{OVERALL_RATING_WORDS}</p>
      )}
    </li>
  );
}

function Questions({ questions }: { questions: ApiPreviewQuestion[] }) {
  return (
    <ul className="mt-1 flex flex-col gap-2">
      {questions.map((question) => (
        <li key={question.questionId}>
          <span className="break-words text-body">{question.prompt}</span>{" "}
          <span className="text-muted">
            {/* A written question here is rated: it counts through its rating, never its words. */}
            {question.kind === "TEXT"
              ? `${ANSWER_LABEL.TEXT}, rated`
              : ANSWER_LABEL[question.kind]}
          </span>
          {question.note ? (
            <span className="block break-words text-muted">
              {question.note}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
