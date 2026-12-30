"use client";

import { useRouter } from "next/navigation";
import { sourceNote } from "@/lib/demo";
import {
  ApprovalMark,
  ButtonLink,
  EmptyState,
  LoadState,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
  rowClick,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import {
  fullName,
  gapHref,
  payrollGapsFor,
  type Employee,
  type PayrollGap,
} from "@/lib/types";

type Row = {
  employee: Employee;
  /** What holds their pay back first, then what does not. */
  gaps: PayrollGap[];
  held: boolean;
};

const toField = (employee: Employee, gap: PayrollGap) =>
  gapHref(employee.id, gap.field);

/** The names a table has room for. */
const SHORT: Record<PayrollGap["field"], string> = {
  bankAccount: "Bank account",
  grossMonthly: "Monthly pay",
  pensionPin: "Pension PIN",
  tin: "TIN",
};

/**
 * Everybody whose record is incomplete, one row each, the ones payroll cannot pay
 * first.
 *
 * The list is the directory's own Incomplete filter, so the two cannot disagree
 * about who is on it. A TIN is named on a row that is here for something else,
 * and never puts anybody here by itself. Every name here opens the exact field, so nobody has to
 * find it by hand, and one button takes them in order.
 */
export function IncompleteRecordsScreen() {
  const router = useRouter();
  const { employees, total, loading, connected, error, reload } =
    useEmployeeDirectory({ pageSize: 200, payrollBlocked: true });

  const rows: Row[] = employees
    .map((employee) => {
      const found = payrollGapsFor(employee);
      return {
        employee,
        gaps: [
          ...found.filter((gap) => gap.blocking),
          ...found.filter((gap) => !gap.blocking),
        ],
        held: found.some((gap) => gap.blocking),
      };
    })
    .filter((row) => row.gaps.some((gap) => !gap.optional))
    .sort((a, b) =>
      a.held === b.held
        ? a.employee.lastName.localeCompare(b.employee.lastName)
        : a.held
          ? -1
          : 1,
    );

  const held = rows.filter((row) => row.held).length;
  const next = rows[0];
  const ready = !loading && !error && rows.length > 0;

  return (
    <>
      <PageHeader
        title="Incomplete records"
        breadcrumb={[
          { href: "/people", label: "Employees" },
          { href: "/people/incomplete", label: "Incomplete records" },
        ]}
        {...(sourceNote(connected)
          ? {
              meta: (
                <span className="text-meta text-muted">
                  {sourceNote(connected)}
                </span>
              ),
            }
          : {})}
        {...(ready
          ? {
              subline:
                held > 0
                  ? `Payroll cannot pay ${String(held)} ${held === 1 ? "person" : "people"} yet`
                  : `${String(total)} ${total === 1 ? "person" : "people"}`,
            }
          : {})}
        {...(ready && next?.gaps[0]
          ? {
              action: (
                <ButtonLink
                  variant="accent"
                  href={toField(next.employee, next.gaps[0])}
                >
                  Start with {next.employee.firstName}
                </ButtonLink>
              ),
            }
          : {})}
      />
      <PageBody>
        {/* A read that failed is not a company with nothing missing: `rows` is
            empty either way, and only one of them may say so. */}
        <LoadState
          loading={loading}
          error={error}
          subject="the incomplete records"
          onRetry={reload}
          skeleton="table"
          hasData={rows.length > 0}
        >
          {rows.length === 0 ? (
            <EmptyState
              art={<ApprovalMark state="done" size={104} />}
              title="Every record is complete"
            />
          ) : (
            <TableWrap caption="People whose records are missing something payroll needs">
              <THead>
                <TH>Employee</TH>
                <TH>Missing</TH>
                <TH className="hidden md:table-cell">Payroll</TH>
              </THead>
              <TBody>
                {rows.map(({ employee, gaps, held: cannotPay }) => (
                  <TR
                    key={employee.id}
                    onClick={rowClick(() =>
                      router.push(
                        gaps[0]
                          ? toField(employee, gaps[0])
                          : `/people/${employee.id}`,
                      ),
                    )}
                  >
                    <TDPrimary
                      avatar={fullName(employee)}
                      personId={employee.id}
                      title={
                        <TextLink href={`/people/${employee.id}`}>
                          {fullName(employee)}
                        </TextLink>
                      }
                      subtitle={employee.jobTitle}
                    />
                    <TD className="whitespace-normal">
                      {gaps.map((gap, i) => (
                        <span key={gap.field}>
                          {i > 0 && ", "}
                          <TextLink href={toField(employee, gap)}>
                            {SHORT[gap.field]}
                          </TextLink>
                        </span>
                      ))}
                    </TD>
                    <TD className="hidden md:table-cell">
                      {cannotPay && (
                        <StatusLine tone="waiting">
                          Cannot be paid yet
                        </StatusLine>
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </LoadState>
      </PageBody>
    </>
  );
}
