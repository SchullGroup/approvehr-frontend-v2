"use client";

import { useState } from "react";
import { Drawer, LoadState } from "@/components/ui";
import { NoticeLine } from "@/components/portal/notice-line";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ScoreParts, scorePartsOf } from "@/components/performance/score-parts";
import {
  outOf5FromBp,
  outOf5Label,
  type ApiHistoryPoint,
} from "@/lib/api/performance";
import { dueLabel } from "@/lib/performance/due-time";
import { stageName } from "@/lib/performance/person-period";
import { useProjectsGate } from "@/lib/store/project-session";
import { useScoreHistory } from "@/lib/store/performance";

/**
 * One person's past scores, as cards (the owner's choice, 24 Nov 2026): a card
 * for each period, newest first, with the score as its big figure and one line
 * saying where the period got to.
 *
 * The whole card opens that period's score broken down by part (`ScoreParts`),
 * and only where there is something recorded to break down.
 *
 * Every figure is the cycle screen's own (the API builds each point from the
 * same register, against the weights that period was frozen with); nothing here
 * recomputes or bands a score.
 *
 * Somebody reading their own history sees final scores only; `withheldNote` is
 * the API's sentence for periods held back, so a missing period is explained.
 */
export function ScoreHistoryScreen({ employeeId }: { employeeId: string }) {
  const detail = useScoreHistory(employeeId, true);
  const history = detail.history;
  const projects = useProjectsGate();
  const [open, setOpen] = useState<ApiHistoryPoint | null>(null);

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/performance", label: "Performance" }]}
        title={history?.employeeName ?? "Past scores"}
        {...(history
          ? {
              subline: [history.jobTitle, history.departmentName]
                .filter(Boolean)
                .join(", "),
            }
          : {})}
      />

      <PageBody className="flex flex-col gap-4">
        {/* The one loading and failure rule. A 403 reaches the reader as the
            server's own sentence, which names the rule. */}
        <LoadState
          loading={detail.loading}
          error={detail.error}
          subject="this person's score history"
          onRetry={detail.reload}
          skeleton="detail"
        >
          {history && (
            <>
              {history.withheldNote && (
                <NoticeLine tone="muted">{history.withheldNote}</NoticeLine>
              )}
              {history.points.length === 0 ? (
                /* A line, not a card with a warning in it: nothing has gone
                   wrong, there is just no period yet. */
                <p className="text-body-sm text-muted">
                  No appraisal period has covered them yet
                </p>
              ) : (
                <ul
                  aria-label="Past scores, newest first"
                  className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                >
                  {[...history.points].reverse().map((point) => (
                    <li key={point.cycleId} className="min-w-0">
                      <PeriodCard
                        point={point}
                        {...(scorePartsOf(point.components, {
                          projects: projects.enabled,
                          sectionParts: point.sectionParts,
                        }).rows.length > 0
                          ? { onOpen: () => setOpen(point) }
                          : {})}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </LoadState>
      </PageBody>

      <Drawer
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open?.cycleName ?? "Period"}
        {...(open && stageLine(open) ? { description: stageLine(open) } : {})}
        size="lg"
      >
        {open && (
          <ScoreParts
            components={open.components}
            sectionParts={open.sectionParts}
            appraisals={open.appraisals}
            notes={[
              open.weightsFrom === "snapshot" &&
                "This period was scored with the weights it started with. Changing the company's weights later does not change it.",
            ]}
          />
        )}
      </Drawer>
    </>
  );
}

/** Where a period got to: its last step once it is over, and when it is due until then. */
function stageLine(point: ApiHistoryPoint): string {
  return [
    stageName(point.stage),
    point.stage !== "PUBLISHED" && point.dueDate
      ? `due ${dueLabel(point)}`
      : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * A period: its name, the score, and where it got to. A button only where there
 * is a breakdown to open.
 */
function PeriodCard({
  point,
  onOpen,
}: {
  point: ApiHistoryPoint;
  onOpen?: () => void;
}) {
  const figure =
    point.scoreOutOf5 ??
    (point.scoreBp === null ? null : outOf5FromBp(point.scoreBp));
  const face = (
    <>
      <span className="block text-body-md font-medium break-words text-ink">
        {point.cycleName}
      </span>
      <span className="mt-6 block">
        {figure === null ? (
          <span className="block text-h3 font-normal text-muted">
            No score yet
          </span>
        ) : (
          <>
            <span className="tabular block text-h2 text-ink">
              {outOf5Label(figure)}
            </span>
            {point.bandLabel && (
              <span className="mt-1 block text-body-md text-ink">
                {point.bandLabel}
              </span>
            )}
          </>
        )}
      </span>
      <span className="mt-auto block pt-4 text-body-sm text-muted">
        {stageLine(point)}
      </span>
    </>
  );
  const shape =
    "flex h-full min-h-44 w-full min-w-0 flex-col rounded-xl border border-line bg-surface p-5 text-left";

  return onOpen ? (
    <button
      type="button"
      onClick={onOpen}
      className={`${shape} cursor-pointer transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
    >
      {face}
    </button>
  ) : (
    <div className={shape}>{face}</div>
  );
}
