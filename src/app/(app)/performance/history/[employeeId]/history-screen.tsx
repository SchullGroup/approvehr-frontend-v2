"use client";

import { useState } from "react";
import {
  Drawer,
  LoadState,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { NoticeLine } from "@/components/portal/notice-line";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ScoreParts, scorePartsOf } from "@/components/performance/score-parts";
import { scoreWords, type ApiHistoryPoint } from "@/lib/api/performance";
import { dueLabel } from "@/lib/performance/due-time";
import { stageName } from "@/lib/performance/person-period";
import { useProjectsGate } from "@/lib/store/project-session";
import { useScoreHistory } from "@/lib/store/performance";

/**
 * One person's past scores: a row for each period, newest first, with where it
 * got to and the score in words, or "No score yet".
 *
 * A row opens that period's score broken down by part (`ScoreParts`), and only
 * where there is something recorded to break down.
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
                <TableWrap caption="Scores by appraisal period, newest first">
                  <THead>
                    <TH>Period</TH>
                    <TH align="right">Score</TH>
                  </THead>
                  <TBody>
                    {[...history.points].reverse().map((point) => {
                      const opens =
                        scorePartsOf(point.components, {
                          projects: projects.enabled,
                          sectionParts: point.sectionParts,
                        }).rows.length > 0;
                      return (
                        <TR
                          key={point.cycleId}
                          {...(opens
                            ? {
                                interactive: true,
                                onClick: rowClick(() => setOpen(point)),
                              }
                            : {})}
                        >
                          <TDPrimary
                            title={
                              opens ? (
                                <button
                                  type="button"
                                  className="cursor-pointer text-left font-medium hover:underline"
                                  onClick={() => setOpen(point)}
                                >
                                  {point.cycleName}
                                </button>
                              ) : (
                                point.cycleName
                              )
                            }
                            subtitle={stageLine(point)}
                          />
                          <TD align="right" className="tabular text-ink">
                            {scoreWords(point) ?? (
                              <span className="text-muted">No score yet</span>
                            )}
                          </TD>
                        </TR>
                      );
                    })}
                  </TBody>
                </TableWrap>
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
