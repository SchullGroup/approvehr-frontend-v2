"use client";

import { Disclosure, LinkedText, StatusLine, TextLink } from "@/components/ui";
import { OpenCv } from "@/components/hiring/open-cv";
import {
  DUPLICATE_REASON,
  hasExtras,
  wordsLabel,
  type AnswerRow,
  type ApplicationExtras,
} from "@/lib/hiring/answers-view";
import { candidateHref } from "@/lib/hiring/candidate-href";
import { formatDay } from "@/lib/time";

type OpenFile = (
  answerId: string,
) => Promise<{ url: string | null; note: string | null }>;

/**
 * What an applicant answered, what they agreed to, and what to look at twice.
 *
 * A flag is a prompt and never a verdict: it is one quiet line beside the answer
 * it is about, with the reason, and never in the red of a rejection. Somebody who
 * applied twice is a link to the earlier application, never a merge.
 *
 * A file is opened the way a CV is, one audited request for one short-lived
 * address, through `openFile`. Nothing here holds an address.
 */
export function ApplicationAnswers({
  extras,
  openFile,
}: {
  extras: ApplicationExtras;
  /** Opens one answer's file; absent when this reader may not, or in a demo. */
  openFile?: OpenFile | undefined;
}) {
  return (
    <div data-testid="application-answers" className="flex flex-col gap-4">
      {extras.duplicate && (
        <p
          data-testid="duplicate-marker"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm"
        >
          <StatusLine tone="waiting" className="whitespace-normal">
            May have applied before, with{" "}
            {DUPLICATE_REASON[extras.duplicate.reason]}
          </StatusLine>
          <TextLink href={candidateHref(extras.duplicate.ofId, "applicant")}>
            See the earlier one
          </TextLink>
        </p>
      )}

      {extras.answers.length > 0 && (
        <dl className="divide-y divide-line border-y border-line">
          {extras.answers.map((row) => (
            <Answer key={row.id} row={row} openFile={openFile} />
          ))}
        </dl>
      )}

      {extras.consent && (
        <Disclosure
          dense
          title={`Agreed to the privacy notice on ${formatDay(extras.consent.acceptedOn)}`}
        >
          <p
            data-testid="consent-record"
            className="text-body-sm leading-relaxed whitespace-pre-line text-body"
          >
            {extras.consent.noticeText}
          </p>
        </Disclosure>
      )}
    </div>
  );
}

export { hasExtras };

function Answer({
  row,
  openFile,
}: {
  row: AnswerRow;
  openFile: OpenFile | undefined;
}) {
  return (
    <div
      data-testid="answer-row"
      data-flagged={row.flagged ? "true" : "false"}
      className="py-3.5"
    >
      <dt className="text-body-sm text-muted">{row.label}</dt>
      <dd className="mt-1 text-body-sm leading-relaxed text-ink">
        {row.file ? (
          row.file.scanStatus === "INFECTED" ? (
            <StatusLine tone="waiting" className="whitespace-normal">
              This file failed the virus check. Ask them for another copy.
            </StatusLine>
          ) : (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="tabular">{row.file.description}</span>
              {openFile && (
                <OpenCv open={() => openFile(row.id)} label="Open file" />
              )}
            </span>
          )
        ) : row.text === null ? (
          <span className="text-faint">Left blank</span>
        ) : row.link ? (
          <TextLink
            href={row.link}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="break-all"
          >
            {row.text}
          </TextLink>
        ) : (
          <span className="whitespace-pre-line">
            <LinkedText>{row.text}</LinkedText>
          </span>
        )}
        {row.words !== null && row.text !== null && (
          <span className="tabular ml-2 text-meta text-muted">
            {wordsLabel(row.words)}
          </span>
        )}
        {row.flagged && (
          <span className="mt-1.5 block">
            <StatusLine tone="waiting" className="whitespace-normal">
              {row.flagReason ?? "Worth a second look"}
            </StatusLine>
          </span>
        )}
      </dd>
    </div>
  );
}
