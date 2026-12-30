"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { FileQuestion, Printer } from "lucide-react";
import { ExportButton } from "@/components/portal/export-button";
import { payslipPdf } from "@/lib/api/exports";
import { Button, ButtonLink, Callout, EmptyState } from "@/components/ui";
import {
  PayslipDocument,
  type PayslipIdentity,
  type YearToDateKobo,
} from "@/components/payroll/payslip-document";
import { RunStatusBadge, SourceBadge } from "@/components/payroll/run-panels";
import {
  company as companyApi,
  type ApiCompanyProfile,
} from "@/lib/api/endpoints";
import { longDate, periodLabel } from "@/lib/api/payroll";
import { usePayrollSettings } from "@/lib/payroll/use-settings";
import { useCompanySettings, useLiveCompanyProfile } from "@/lib/store/company";
import { useEmployee, useEmployeeDirectory } from "@/lib/store/employees-api";
import { usePayslipRecord } from "@/lib/store/payroll";
import { EmailOnePayslip } from "./email-one";

/**
 * The company identity block, live when connected.
 *
 * `useCompanySettings()` is a pure localStorage store with no idea whether the
 * browser is talking to a real company — reading it unconditionally is what
 * put a demo company's name and RC number on a real customer's printed
 * payslip. `record.connected` is the same signal every other part of this
 * page already reads (`SourceBadge`, the `rates` prop below); this hook just
 * asks it too, for the one thing it did not yet gate.
 */

/**
 * One payslip.
 *
 * ## The actions, and how they got here
 *
 * There were three buttons: Print, Download PDF, Email to employee. Two of them
 * did nothing at all — there was no PDF renderer and no mail transport — and a
 * control that looks like it sends a payslip and does not is worse than no
 * control, so both were removed and Print was left.
 *
 * **Download PDF is back, because the renderer exists now** (`lib/pdf.ts` and
 * `modules/payroll/payslip-pdf.ts` on the API). It is connected-only: offline
 * there is no server to render it, and Print is right beside it as the honest
 * route to the same result.
 *
 * **So is the email, for this one person.** The API emails a payslip as a PDF
 * attachment (nothing to sign in to), and can send to one person on a run. The
 * button here sends this payslip only; the run's "Send payslips" still reaches
 * everybody who has not had theirs. It is connected-only, and absent until the
 * run is approved and for anybody who may not run payroll.
 *
 * ## Where the identity block comes from
 *
 * The payslip carries a name and an employee number; job title, tax state,
 * pension PIN and account number live on the employee record. Those are read
 * from whichever directory is live, so the block fills in the same way in both
 * modes — and anything genuinely unknown prints as a dash rather than being
 * guessed at.
 *
 * The company header follows the same rule and used not to: it read the
 * localStorage-only demo settings unconditionally, so a real customer's
 * printed payslip carried a fabricated legal name and RC number. `useCompanyIdentity`
 * fetches the real `/company/profile` whenever `record.connected` is true;
 * the demo store is now only reached in demo mode.
 */
export function PayslipView({ id }: { id: string }) {
  const params = useSearchParams();
  const runHint = params.get("run");

  const record = usePayslipRecord(id, runHint);
  const { employees } = useEmployeeDirectory({ pageSize: 200 });
  /* The one person this payslip is about, for the statutory identifiers the
     directory withholds. See the note on `identity` below. */
  const onFile = useEmployee(record.payslip?.employeeId ?? "").employee;
  /* Quoting this browser's settings on a demo payslip cannot drift, and the
     reason changed: a demo payslip is now read from fixed illustrative figures
     rather than computed here, and the demo run **withholds** those figures
     entirely once the settings no longer match what they were generated on. So a
     demo payslip existing is itself proof that these rates are the ones behind
     it. Against the API the rates are unknown for a stored payslip and are left
     off rather than derived. */
  const { settings } = usePayrollSettings();
  const { settings: demoCompany } = useCompanySettings();
  /* The same hook `/settings/company` reads. It used to be a copy living
     here, which is how that screen and this one came to disagree about the
     same company: this one was fixed and that one was not. */
  const liveCompany = useLiveCompanyProfile().profile;

  if (record.loading) {
    return <p className="text-body-sm text-muted">Finding this payslip…</p>;
  }

  if (!record.payslip || !record.run) {
    return (
      <EmptyState
        plain
        icon={<FileQuestion aria-hidden="true" />}
        title={record.refused ? "Not your payslip" : "No payslip here"}
        description={
          record.refused
            ? record.refused
            : record.connected
              ? "Nothing with this reference turned up in the last six runs. It may belong to an older period."
              : "This payslip is not in this browser."
        }
        action={
          <ButtonLink href="/payroll/payslips" variant="secondary">
            Back to payslips
          </ButtonLink>
        }
      />
    );
  }

  const slip = record.payslip;
  const run = record.run;
  const person = employees.find((employee) => employee.id === slip.employeeId);

  /*
   * Three of these come from the employee's OWN record, not the directory row.
   *
   * `GET /employees` deliberately returns presence booleans — `hasPensionPin`,
   * `hasBankAccount`, `hasTin` — and withholds the values, which is right: a
   * directory listing has no business spraying two hundred people's pension
   * PINs and account numbers across the wire. `GET /employees/:id` carries
   * them. This screen read the list row for all seven fields, so `taxState`,
   * `pensionPin` and `bankAccount` were `undefined` on every payslip and the
   * document printed "—" for all three, for everybody, always. `jobTitle` and
   * `department` ARE on the list row, which is why those two looked right and
   * hid the other three.
   *
   * One extra request, on a page that shows one payslip. `useEmployee` is the
   * same hook `/people/[id]` and `/profile` use; it no-ops offline and on a
   * non-uuid id, so the demo path is unchanged.
   *
   * Still `?? null` rather than a fallback: absent must stay absent. An
   * employee with no pension PIN has no pension PIN, and `Detail` renders that
   * as "—" honestly. What was wrong was never the dash — it was that the value
   * had no way of arriving.
   */
  const identity: PayslipIdentity = {
    name: slip.name,
    employeeNo: slip.employeeNo,
    /* From the payslip, which everybody who may read it is sent. The directory
       row is HR's, so staff saw a dash for their own job. */
    jobTitle: slip.jobTitle ?? person?.jobTitle ?? null,
    department: slip.department ?? person?.department ?? null,
    taxState: slip.issuedAs
      ? slip.issuedAs.taxState
      : (onFile?.taxState ?? person?.taxState ?? null),
    pensionPin: onFile?.pensionPin ?? person?.pensionPin ?? null,
    /* Where this money went, once it has gone. The record says where the next
       pay goes, and reading it here rewrote every old payslip when somebody
       changed banks. */
    bankAccount: slip.paidTo
      ? slip.paidTo.accountNumber
      : (onFile?.bankAccount ?? person?.bankAccount ?? null),
    bankName: slip.paidTo
      ? slip.paidTo.bankName
      : (onFile?.bankName ?? person?.bankName ?? null),
  };

  /* Projected, and labelled as projected, only where nothing better exists.
     Summing the real runs needs every approved run for the year, which is a
     dozen requests for one page — so connected mode shows no year-to-date at
     all rather than a figure somebody might file a return against. */
  const months = Number(run.period.slice(5, 7));
  const ytd: YearToDateKobo | undefined = record.projectYearToDate
    ? {
        monthsElapsed: months,
        grossKobo: slip.grossKobo * months,
        payeKobo: slip.payeKobo * months,
        pensionEmployeeKobo: slip.pensionEmployeeKobo * months,
        nhfKobo: slip.nhfKobo * months,
        netKobo: slip.netKobo * months,
        projected: true,
      }
    : undefined;

  return (
    <div className="flex flex-col gap-5">
      <div className="no-print flex flex-wrap items-center gap-3">
        <SourceBadge connected={record.connected} />
        <RunStatusBadge status={run.status} />
        <Button variant="secondary" size="sm" onClick={() => window.print()}>
          <Printer aria-hidden="true" className="size-3.5" />
          Print
        </Button>
        {/* Connected only. Offline there is no server to render it, and a
            button whose only outcome is a refusal teaches people the product is
            broken — the browser's print dialogue is the honest route to the
            same result and is right there beside it. */}
        {record.connected && (
          <ExportButton
            label="Download PDF"
            download={() => payslipPdf(slip.id)}
          />
        )}
        {record.connected && (
          <EmailOnePayslip
            runId={run.id}
            employeeId={slip.employeeId}
            name={slip.name}
            approved={run.status === "APPROVED" || run.status === "PAID"}
            emailedAt={slip.emailedAt ?? null}
          />
        )}
      </div>

      <PayslipDocument
        employee={identity}
        slip={slip}
        period={periodLabel(run.period)}
        payDate={longDate(run.payDate)}
        company={
          slip.issuedAs
            ? {
                name: slip.issuedAs.company.name,
                rc: slip.issuedAs.company.rcNumber ?? "—",
                address: slip.issuedAs.company.address || "—",
                logoUrl: liveCompany?.logoUrl ?? null,
              }
            : record.connected
              ? {
                  name: liveCompany?.legalName ?? "—",
                  rc: liveCompany?.rcNumber ?? "—",
                  address: liveCompany
                    ? [liveCompany.addressLine, liveCompany.city]
                        .filter(Boolean)
                        .join(", ") || "—"
                    : "—",
                  logoUrl: liveCompany?.logoUrl ?? null,
                }
              : {
                  name: demoCompany.profile.legalName,
                  rc: demoCompany.profile.rcNumber,
                  address: `${demoCompany.profile.address}, ${demoCompany.profile.city}`,
                }
        }
        {...(record.connected
          ? {}
          : {
              rates: {
                pensionEmployee: settings.pension.employeeRate,
                pensionEmployer: settings.pension.employerRate,
                nhf: settings.nhf.rate,
                nhfBasis: settings.nhf.basis,
              },
            })}
        {...(ytd ? { ytd } : {})}
      />

      {run.status !== "APPROVED" && run.status !== "PAID" && (
        <Callout
          tone="warning"
          title="This run has not been approved"
          className="no-print"
        >
          The figures can still change. Do not hand this to an employee until
          the run is approved.
        </Callout>
      )}
    </div>
  );
}
