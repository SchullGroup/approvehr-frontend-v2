"use client";

import { Button, LoadState, Modal, Skeleton } from "@/components/ui";
import type { CriteriaPreview, PreviewRow } from "@/lib/hiring/screening/model";
import { count } from "@/lib/hiring/screening/score";

/**
 * "This would score these applicants like so", before anything is saved.
 *
 * It is tried on a sample: the newest applicants whose CV has been read, because a
 * CV nobody has read has no words to try a draft on. So it says how many it was
 * tried on and how many there were to choose from, and never reads as a count of
 * everybody. Each person shows the score they have now and the one the draft would
 * give, in words, so a change is a sentence and not a colour.
 */

const BANDS = Array.from({ length: 10 }, (_, index) =>
  index === 9
    ? "90 to 100"
    : `${String(index * 10)} to ${String(index * 10 + 9)}`,
);

/** "72, up 12 from 60": the draft's score and what it did, in words. */
export function changeWords(row: PreviewRow): string {
  if (row.next === null) {
    return row.current === null
      ? "No score either way"
      : `No score with these. They have ${String(row.current)} now`;
  }
  if (row.current === null) return `Fit ${String(row.next)}, with no score now`;
  if (row.change === 0) return `Fit ${String(row.next)}, no change`;
  const by = Math.abs(row.change ?? 0);
  return `Fit ${String(row.next)}, ${(row.change ?? 0) > 0 ? "up" : "down"} ${String(by)} from ${String(row.current)}`;
}

export function CriteriaPreviewDialog({
  status,
  preview,
  message,
  onRetry,
  onClose,
}: {
  status: "idle" | "loading" | "ready" | "failed";
  preview: CriteriaPreview | null;
  message: string | null;
  onRetry: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="On current applicants"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {status === "failed" ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-body-sm text-ink">
            {message}
          </p>
          <Button size="sm" variant="outline" onClick={onRetry}>
            Try again
          </Button>
        </div>
      ) : (
        <LoadState
          loading={preview === null}
          error={null}
          subject="the preview"
          onRetry={onRetry}
          skeleton={<Skeleton className="h-40 w-full" />}
        >
          {preview && <Preview preview={preview} />}
        </LoadState>
      )}
    </Modal>
  );
}

function Preview({ preview }: { preview: CriteriaPreview }) {
  if (preview.sampled === 0) {
    return (
      <p data-testid="criteria-preview" className="text-body-sm text-body">
        Nobody to try it on yet. No applicant has a CV that has been read.
      </p>
    );
  }
  const widest = Math.max(1, ...preview.bands);
  return (
    <div data-testid="criteria-preview" className="flex flex-col gap-6">
      <p className="tabular text-body-sm text-body">
        {preview.sampled >= preview.available
          ? `Tried on ${preview.available === 1 ? "the one applicant" : `all ${count(preview.available)} applicants`}`
          : `Tried on the newest ${count(preview.sampled)} of ${count(preview.available)} applicants`}{" "}
        whose CV has been read. {count(preview.scored)} would get a score
        {preview.notScorable > 0
          ? `, and ${count(preview.notScorable)} would not, because there is too little in the CV to judge`
          : ""}
        {preview.mean !== null
          ? `. The average would be ${String(preview.mean)}`
          : ""}
        . Nothing is saved.
      </p>

      {preview.rows.length > 0 && (
        <ul
          aria-label="Each person tried"
          className="divide-y divide-line border-y border-line"
        >
          {preview.rows.map((row) => (
            <li key={row.id} className="py-2.5">
              <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="min-w-0 text-body-sm font-medium text-ink [overflow-wrap:anywhere]">
                  {row.name}
                </span>
                <span className="tabular text-body-sm text-ink">
                  {changeWords(row)}
                </span>
              </span>
              {row.reasons && (
                <span className="block text-body-sm text-muted">
                  {row.reasons}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* For a handful of people the list above already says it. */}
      {preview.scored >= 10 && (
        <ul className="flex flex-col gap-1.5" aria-label="Scores by band">
          {BANDS.map((band, index) => {
            const n = preview.bands[index] ?? 0;
            return (
              <li
                key={band}
                className="tabular grid grid-cols-[5.5rem_1fr_3rem] items-center gap-3 text-body-sm"
              >
                <span className="text-muted">{band}</span>
                <span
                  aria-hidden="true"
                  className="h-2 overflow-hidden rounded-full bg-sunken"
                >
                  <span
                    className="block h-full rounded-full bg-accent"
                    style={{ width: `${String((n / widest) * 100)}%` }}
                  />
                </span>
                <span className="text-right text-body">{count(n)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
