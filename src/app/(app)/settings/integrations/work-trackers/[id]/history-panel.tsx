"use client";

import {
  LEDGER_TABLE,
  LoadState,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import type { ApiSyncRun } from "@/lib/api/work-trackers";
import { useOrgTimezone } from "@/lib/store/session";
import type { ListRead } from "@/lib/store/work-trackers";
import { formatDateTimeShort } from "@/lib/time";

export function HistoryPanel({ runs }: { runs: ListRead<ApiSyncRun> }) {
  const timeZone = useOrgTimezone();
  return (
    <LoadState
      loading={runs.items === null && !runs.error}
      error={runs.error}
      subject="the sync history"
      onRetry={runs.reload}
      hasData={(runs.items?.length ?? 0) > 0}
      skeleton="table"
    >
      {runs.items?.length === 0 ? (
        <p className="border-t border-line py-4 text-body-sm text-muted">
          No syncs yet
        </p>
      ) : (
        <TableWrap caption="Sync history" className={LEDGER_TABLE}>
          <THead>
            <TH>When</TH>
            <TH align="right">Tickets read</TH>
            <TH align="right" className="max-md:hidden">
              Stored
            </TH>
            <TH align="right" className="max-md:hidden">
              Added as evidence
            </TH>
            <TH align="right" className="max-md:hidden">
              Nobody matched
            </TH>
          </THead>
          <TBody>
            {(runs.items ?? []).map((run) => (
              <TR key={run.id}>
                <TDPrimary
                  title={formatDateTimeShort(run.startedAt, timeZone)}
                  subtitle={
                    <>
                      <span className="block">
                        {run.trigger === "MANUAL" ? "By hand" : "Daily"}
                      </span>
                      <span className="block md:hidden">
                        {run.stored} stored, {run.linked} added as evidence,{" "}
                        {run.skippedUnmatched} not matched
                      </span>
                      {run.error ? (
                        <>
                          <StatusLine tone="waiting">Stopped early</StatusLine>
                          <span className="block max-w-100">{run.error}</span>
                        </>
                      ) : (
                        !run.finishedAt && (
                          <StatusLine tone="waiting">Running</StatusLine>
                        )
                      )}
                    </>
                  }
                />
                <TD align="right">{run.fetched}</TD>
                <TD align="right" className="max-md:hidden">
                  {run.stored}
                </TD>
                <TD align="right" className="max-md:hidden">
                  {run.linked}
                </TD>
                <TD align="right" className="max-md:hidden">
                  {run.skippedUnmatched}
                </TD>
              </TR>
            ))}
          </TBody>
        </TableWrap>
      )}
    </LoadState>
  );
}
