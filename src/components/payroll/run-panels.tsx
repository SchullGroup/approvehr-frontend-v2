"use client";

import { formatDay } from "@/lib/time";
import { sourceNote } from "@/lib/demo";
import { Scale } from "lucide-react";
import {
  Disclosure,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  StatusLine,
  type StatusTone,
} from "@/components/ui";
import {
  STATUS_LABEL,
  formatKobo,
  type Discrepancy,
  type PayrollRunStatus,
  type RunExclusion,
} from "@/lib/api/payroll";

/** The panels the payroll screens share. */

/* ------------------------------------------------------------ where from */

/** Which source the figures came from, stated rather than implied. */
export function SourceBadge({
  connected,
  loading = false,
  error,
}: {
  connected: boolean;
  loading?: boolean;
  error?: { message: string } | null;
}) {
  const label = sourceNote(connected);
  /* Nothing to say takes no room: an empty row left a gap above the page. */
  if (!label && !loading && !error) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {label && (
        <Badge tone="warning" size="sm" dot>
          {label}
        </Badge>
      )}
      {loading && <span className="text-meta text-muted">Loading…</span>}
      {error && (
        <span className="text-meta text-warning-text">{error.message}</span>
      )}
    </div>
  );
}

const STATUS_TONE: Record<PayrollRunStatus, StatusTone> = {
  DRAFT: "quiet",
  IN_REVIEW: "waiting",
  APPROVED: "moving",
  PAID: "good",
  CANCELLED: "quiet",
};

export function RunStatusBadge({ status }: { status: PayrollRunStatus }) {
  return (
    <StatusLine tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</StatusLine>
  );
}

/* --------------------------------------------------------- who was left off */

/** Everybody left off this payroll, why, and who decided. */
export function ExcludedList({
  exclusions,
  onPutBack,
  busyFor,
}: {
  exclusions: RunExclusion[];
  /** Omitted on a read-only surface, or once the run is approved. */
  onPutBack?: (exclusion: RunExclusion) => void;
  busyFor?: string | null;
}) {
  if (exclusions.length === 0) return null;

  /* Closed, and only names and reasons inside: these are decisions already
     made, not something that needs anybody. */
  return (
    <Disclosure
      title={`${String(exclusions.length)} not on this payroll`}
      level={3}
    >
      <ul className="divide-y divide-line">
        {exclusions.map((exclusion) => (
          <li
            key={exclusion.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"
          >
            <div className="min-w-0 flex-1">
              <p className="text-body-sm font-medium text-ink">
                {exclusion.name}
              </p>
              <p className="text-meta text-muted">
                {[
                  exclusion.reason,
                  `${exclusion.decidedBy ? `${exclusion.decidedBy}, ` : ""}${formatDay(exclusion.excludedAt)}`,
                ]
                  .filter(Boolean)
                  .join(" ")}
              </p>
            </div>
            {onPutBack && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onPutBack(exclusion)}
                loading={busyFor === exclusion.employeeId}
                disabled={busyFor !== null && busyFor !== undefined}
              >
                Put back
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}

/* ------------------------------------------------------- the gate itself */

/**
 * The reconciliation gate.
 *
 * A run whose figures do not add up must never be presentable as fine. An audit
 * of the live incumbent on 20 August 2026 found one of its own runs paying out
 * ₦1.47m more than it cost — rendered on screen without complaint — and the
 * failure was not the arithmetic but that nothing between the arithmetic and
 * the screen ever asked whether the answer added up.
 *
 * So this shows the figures that were compared, both of them, rather than
 * saying something went wrong. The two numbers side by side are what makes the
 * problem findable.
 */
export function DiscrepancyPanel({
  discrepancies,
}: {
  discrepancies: Discrepancy[];
}) {
  if (discrepancies.length === 0) return null;

  return (
    <Card>
      <CardHeader title="These figures do not agree yet" />
      <CardBody className="flex flex-col gap-3">
        {discrepancies.map((d, i) => (
          <div
            key={`${d.code}-${d.employeeId ?? "run"}-${i}`}
            className="rounded-md border border-line p-3"
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-warning-text [&>svg]:size-4"
              >
                <Scale />
              </span>
              <p className="min-w-0 flex-1 text-body-sm leading-relaxed text-ink">
                {d.message}
              </p>
            </div>
            <dl className="mt-2.5 grid gap-x-6 gap-y-1 pl-7 sm:grid-cols-2">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-meta text-body">Should be</dt>
                <dd className="tabular text-body-sm font-medium text-ink">
                  {formatKobo(d.expectedKobo)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-meta text-body">Came out as</dt>
                <dd className="tabular text-body-sm font-medium text-warning-text">
                  {formatKobo(d.actualKobo)}
                </dd>
              </div>
            </dl>
          </div>
        ))}
      </CardBody>
    </Card>
  );
}
