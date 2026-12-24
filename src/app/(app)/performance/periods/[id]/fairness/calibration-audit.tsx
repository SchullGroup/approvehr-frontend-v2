"use client";

import {
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { LoadFailure } from "@/components/portal/load-failure";
import { useCan } from "@/lib/permissions";
import { useOrgTimezone } from "@/lib/store/session";
import { outOf5 } from "@/lib/performance/fairness-words";
import { formatDateShort } from "@/lib/time";
import { useCycleFairness } from "@/lib/store/performance";

/**
 * Who had their score moved at calibration, and why: the audit trail.
 *
 * It lives on the period page, beside the register, and **only once a score has
 * been moved** (the caller mounts it from the register's own rows, so a period
 * with no moves makes no extra read). The by-group figures are fairness analysis,
 * and sit on the fairness check's Groups tab.
 */
export function CalibrationAudit({ cycleId }: { cycleId: string }) {
  const allowed = useCan("VIEW_FAIRNESS");
  // periods=1: this is always an audit of this cycle only, not a rolling window.
  const detail = useCycleFairness(cycleId, 1, allowed);
  const data = detail.fairness;
  const timeZone = useOrgTimezone();

  if (!allowed || !detail.available) return null;

  if (detail.loading && !data) {
    return null;
  }

  if (detail.error) {
    return (
      <LoadFailure
        subject="the score changes"
        error={detail.error}
        onRetry={detail.reload}
      />
    );
  }

  if (!data) return null;

  const { calibration } = data;
  if (calibration.moved === 0) return null;
  const latest = calibration.latest ?? [];
  if (latest.length === 0) return null;
  const date = (iso: string) => formatDateShort(iso, timeZone);

  return (
    <LedgerSection title="Score changes">
      <TableWrap caption="Score changes">
        <THead>
          <TH>Person</TH>
          <TH className="text-right">Score</TH>
          <TH>By</TH>
          <TH>Reason</TH>
        </THead>
        <TBody>
          {latest.map((move) => (
            <TR key={move.id}>
              <TDPrimary title={move.employeeName} subtitle={date(move.at)} />
              <TD className="whitespace-nowrap text-right tabular-nums">
                {outOf5(move.previousBp ?? move.computedBp)} →{" "}
                {move.calibratedBp === null
                  ? `${outOf5(move.computedBp)} (put back)`
                  : outOf5(move.calibratedBp)}
              </TD>
              <TD>{move.actorName ?? "Not recorded"}</TD>
              <TD className="text-muted">{move.reason ?? "None given"}</TD>
            </TR>
          ))}
        </TBody>
      </TableWrap>
    </LedgerSection>
  );
}
