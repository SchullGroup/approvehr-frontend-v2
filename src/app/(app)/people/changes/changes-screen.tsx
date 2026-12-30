"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, TrendingUp } from "lucide-react";
import {
  Button,
  EmptyState,
  LedgerSection,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
  LoadState,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useCan } from "@/lib/permissions";
import type { ApiEmploymentChangeRow } from "@/lib/api/endpoints";
import {
  DEMO_CHANGE_REASON,
  useEmploymentChanges,
} from "@/lib/store/employment-changes";
import { money } from "@/lib/pay/flags";
import { LinkedQueryLine } from "@/components/queries/linked-query";
import { readableDate } from "@/lib/audit/language";
import { useGrades } from "@/lib/store/grades";
import { ProposeChangeDialog } from "./propose-dialog";
import { DecideChangeDialog } from "./decide-dialog";

/**
 * Promotions, transfers, regrades and pay changes in flight: the ones waiting
 * for a decision, and the ones agreed whose day has not come. Nothing on any
 * record has moved for the second kind, which is why they are kept apart. Once
 * applied a change is history, and is on the person's own record.
 */
export function ChangesScreen() {
  const { rows, loading, error, unavailable, reload } = useEmploymentChanges();
  const [proposing, setProposing] = useState(false);
  const [deciding, setDeciding] = useState<ApiEmploymentChangeRow | null>(null);
  /* `?change=<id>` is where My approvals sends somebody to decide a promotion
     or pay change (U17): the change opens in its decide dialog. Derived, not
     copied into state, so it opens on the first paint once the rows are in;
     closing it is remembered so it does not open again. */
  const linked = useSearchParams().get("change");
  const [linkClosed, setLinkClosed] = useState(false);

  /* Two separate calls rather than `canEdit && canApprove`: `&&`
     short-circuits, which makes the second a conditional hook and changes the
     hook order on any render where the first is false. `attendance-screen.tsx`
     carries the same warning. */
  const canApprove = useCan("APPROVE_EMPLOYMENT_CHANGE");
  const canPropose = useCan("EDIT_RECORDS");
  /* So a regrade names the grade (UAT 23 Nov, L13: HR-27). The read is gated on
     the pay permissions inside the hook; without them it stays "a new grade". */
  const grades = useGrades();
  const gradeNames = grades.on
    ? new Map(grades.rows.map((g) => [g.id, g.name]))
    : null;

  const waiting = rows.filter((row) => row.status === "PENDING_APPROVAL");
  const fromLink =
    linked && !linkClosed && canApprove
      ? (waiting.find((row) => row.id === linked) ?? null)
      : null;
  const open = deciding ?? fromLink;
  const agreed = rows.filter((row) => row.status === "SCHEDULED");

  return (
    <>
      <PageHeader
        title="Promotions and transfers"
        action={
          canPropose ? (
            <Button
              size="sm"
              variant="accent"
              disabled={unavailable}
              onClick={() => setProposing(true)}
            >
              <Plus aria-hidden="true" className="size-4" />
              Propose a change
            </Button>
          ) : undefined
        }
      />
      <PageBody className="flex flex-col gap-10">
        <LoadState
          loading={loading}
          error={error}
          subject="promotions and transfers"
          onRetry={reload}
          skeleton="table"
        >
          {unavailable && (
            <p className="text-body-sm text-muted">{DEMO_CHANGE_REASON}</p>
          )}

          {waiting.length === 0 && agreed.length === 0 && !unavailable && (
            <EmptyState
              mood="caught-up"
              icon={<TrendingUp aria-hidden="true" />}
              title="No changes waiting"
            />
          )}

          {waiting.length > 0 && (
            <LedgerSection title="Waiting for a decision">
              <ChangeTable
                caption="Employment changes waiting for a decision"
                rows={waiting}
                gradeNames={gradeNames}
                action={
                  canApprove
                    ? (row) => (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={unavailable}
                          onClick={() => setDeciding(row)}
                        >
                          Decide
                        </Button>
                      )
                    : null
                }
              />
            </LedgerSection>
          )}

          {agreed.length > 0 && (
            <LedgerSection title="Agreed, starting soon">
              <ChangeTable
                caption="Employment changes agreed and awaiting their effective date"
                rows={agreed}
                gradeNames={gradeNames}
                agreed
                action={
                  canPropose
                    ? (row) => (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={unavailable}
                          onClick={() => setDeciding(row)}
                        >
                          Withdraw
                        </Button>
                      )
                    : null
                }
              />
            </LedgerSection>
          )}
        </LoadState>
      </PageBody>

      {proposing && <ProposeChangeDialog onClose={() => setProposing(false)} />}
      {open && (
        <DecideChangeDialog
          row={open}
          onClose={() => {
            setDeciding(null);
            setLinkClosed(true);
          }}
        />
      )}
    </>
  );
}

function ChangeTable({
  caption,
  rows,
  gradeNames,
  agreed = false,
  action,
}: {
  caption: string;
  rows: readonly ApiEmploymentChangeRow[];
  gradeNames: ReadonlyMap<string, string> | null;
  /** Approved: the reason was read when it was decided, so the date leads. */
  agreed?: boolean;
  action: ((row: ApiEmploymentChangeRow) => React.ReactNode) | null;
}) {
  return (
    <TableWrap caption={caption}>
      <THead>
        <TH>Employee</TH>
        <TH>Change</TH>
        <TH className="hidden sm:table-cell">Takes effect</TH>
        {action && (
          <TH align="right">
            <span className="sr-only">Actions</span>
          </TH>
        )}
      </THead>
      <TBody>
        {rows.map((row) => {
          const what = summarise(row, gradeNames);
          return (
            <TR key={row.id}>
              <TDPrimary
                className="whitespace-nowrap"
                avatar={row.name}
                personId={row.employeeId}
                title={
                  <TextLink href={`/people/${row.employeeId}`}>
                    {row.name}
                  </TextLink>
                }
                subtitle={row.employeeNo ?? undefined}
              />
              <TD className="max-w-md">
                <span className="block font-medium text-ink">
                  {row.kindLabel}
                </span>
                {what && <span className="block text-body">{what}</span>}
                {/* On a phone there is no room for the date's own column. */}
                <span className="block text-muted sm:hidden">
                  From {readableDate(row.effectiveOn)}
                </span>
                {!agreed && row.note && (
                  <span
                    className="mt-0.5 line-clamp-2 text-meta text-muted"
                    title={row.note}
                  >
                    {row.note}
                  </span>
                )}
                {/* The query it followed, only where the server sent one. */}
                <LinkedQueryLine
                  queryId={row.queryId}
                  reference={row.queryReference}
                  className="mt-1 text-meta text-muted"
                />
              </TD>
              <TD className="tabular hidden whitespace-nowrap sm:table-cell">
                {readableDate(row.effectiveOn)}
                {agreed && (
                  <span className="block text-meta text-muted">
                    {row.daysUntilEffective < 0
                      ? "Late, not applied yet"
                      : row.daysUntilEffective === 0
                        ? "Today"
                        : `In ${row.daysUntilEffective} ${row.daysUntilEffective === 1 ? "day" : "days"}`}
                  </span>
                )}
              </TD>
              {action && <TD align="right">{action(row)}</TD>}
            </TR>
          );
        })}
      </TBody>
    </TableWrap>
  );
}

/**
 * One line saying what the change actually does, for a table cell.
 *
 * The money is spelt out, because it is the part that commits the company and
 * a row reading "jobTitle, grossMonthly" tells an approver which columns move
 * and nothing about what they are agreeing to. Ids are not resolved here —
 * naming a department would cost this screen a second read, and the kind badge
 * beside it already says which sort of move it is.
 */
export function summarise(
  row: ApiEmploymentChangeRow,
  /** Null where the company does not use salary grades. */
  gradeNames?: ReadonlyMap<string, string> | null,
): string {
  const to = row.toValue;
  if (!to) return "";
  const parts: string[] = [];
  if (to.jobTitle !== undefined && to.jobTitle !== null) {
    parts.push(`to ${to.jobTitle}`);
  }
  if (to.grossMonthlyKobo !== undefined && to.grossMonthlyKobo !== null) {
    parts.push(`${money(to.grossMonthlyKobo)} a month`);
  }
  if (to.dailyRateKobo !== undefined && to.dailyRateKobo !== null) {
    parts.push(`${money(to.dailyRateKobo)} a day`);
  }
  if (to.departmentId !== undefined) parts.push("new department");
  if (to.managerId !== undefined) parts.push("new manager");
  if (to.workLocationId !== undefined) parts.push("new office");
  /* With grades switched off it is named only when nothing else is changing, so
     nobody is asked to approve an empty line. */
  if (
    to.salaryGradeId !== undefined &&
    (gradeNames !== null || parts.length === 0)
  ) {
    const grade = to.salaryGradeId ? gradeNames?.get(to.salaryGradeId) : null;
    parts.push(grade ? `to ${grade}` : "new grade");
  }
  return parts.join(" · ");
}
