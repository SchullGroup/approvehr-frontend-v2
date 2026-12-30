"use client";

import {
  LedgerSection,
  ProgressMeter,
  StatusLine,
  TextLink,
} from "@/components/ui";
import { RECOMMENDATION_LABEL } from "@/lib/api/recruitment";
import type {
  RetentionLine,
  ScoreSummary,
  SentEmail,
} from "@/lib/hiring/comms/model";
import { emailLine } from "@/lib/hiring/comms/status";
import { formatDateShort, formatDateTimeShort } from "@/lib/time";

/** Every email this person has had or is owed, and why any was not sent. */
export function RecordEmails({
  emails,
  timeZone,
}: {
  emails: readonly SentEmail[];
  timeZone: string;
}) {
  return (
    <ul className="divide-y divide-line">
      {emails.map((email) => {
        const line = emailLine(email.status, email.note, email.sentAt, (iso) =>
          formatDateTimeShort(iso, timeZone),
        );
        return (
          <li key={email.id} className="flex flex-col gap-1 py-3">
            <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <span className="text-body-sm font-medium text-ink">
                {email.subject ?? email.kindLabel}
              </span>
              <StatusLine
                tone={
                  line.tone === "success"
                    ? "good"
                    : line.tone === "info" || line.tone === "neutral"
                      ? "moving"
                      : "waiting"
                }
              >
                {line.label}
              </StatusLine>
            </span>
            <span className="text-body-sm text-muted">
              {email.because} · {formatDateTimeShort(email.createdAt, timeZone)}
            </span>
            {line.detail && (
              <span className="text-body-sm text-body">{line.detail}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ----------------------------------------------------------------------- score */

const TALLY: { key: keyof ScoreSummary["recommendations"]; label: string }[] = [
  { key: "STRONG_YES", label: RECOMMENDATION_LABEL.STRONG_YES },
  { key: "YES", label: RECOMMENDATION_LABEL.YES },
  { key: "NO", label: RECOMMENDATION_LABEL.NO },
  { key: "STRONG_NO", label: RECOMMENDATION_LABEL.STRONG_NO },
];

/** What the panel made of them: every scorecard handed in, out of five. */
export function InterviewScoreCard({ score }: { score: ScoreSummary }) {
  if (score.composite === null) return null;
  const tally = TALLY.filter((entry) => score.recommendations[entry.key] > 0);
  return (
    <LedgerSection title="Interview score">
      <div className="border-t border-line pt-4">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="tabular text-h3 text-ink">
            {score.composite.toFixed(1)}
          </span>
          <span className="text-body-sm text-muted">
            out of {String(score.outOf)}, from {score.scorecardsSubmitted}{" "}
            {score.scorecardsSubmitted === 1 ? "scorecard" : "scorecards"}
          </span>
        </p>
        {tally.length > 0 && (
          <p className="mt-1 text-body-sm text-body">
            {tally
              .map(
                (entry) =>
                  `${String(score.recommendations[entry.key])} said ${entry.label.toLowerCase()}`,
              )
              .join(" · ")}
          </p>
        )}
        {score.byCompetency.length > 0 && (
          <div className="mt-5 grid gap-x-10 gap-y-3 sm:grid-cols-2">
            {score.byCompetency.map((entry) => (
              <ProgressMeter
                key={entry.competency}
                size="sm"
                label={entry.competency}
                value={entry.average}
                max={score.outOf}
                valueLabel={entry.average.toFixed(1)}
              />
            ))}
          </div>
        )}
      </div>
    </LedgerSection>
  );
}

/* ------------------------------------------------------------------- retention */

const REASON: Record<NonNullable<RetentionLine["reason"]>, string | null> = {
  none_set: null,
  hired: null,
  talent_pool:
    "Kept in the talent pool, so this record is not scheduled for deletion.",
  still_active:
    "Still in progress on another role, so this record is not scheduled for deletion.",
};

/** When this person's record is scheduled to be deleted, or why it is not. Quiet when there is nothing to say. */
export function DeletionNotice({ line }: { line: RetentionLine }) {
  if (line.scheduledDeletionOn) {
    return (
      <p className="text-meta text-muted">
        Scheduled for deletion on{" "}
        <span className="font-medium text-ink">
          {formatDateShort(`${line.scheduledDeletionOn}T00:00:00Z`, "UTC")}
        </span>
        , under your{" "}
        <TextLink href="/hiring/settings/retention">retention period</TextLink>.
      </p>
    );
  }
  const reason = line.reason ? REASON[line.reason] : null;
  return reason ? <p className="text-meta text-muted">{reason}</p> : null;
}
