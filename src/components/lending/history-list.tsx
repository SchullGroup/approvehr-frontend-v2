"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Button, Drawer, DrawerSection, EmptyState } from "@/components/ui";
import { QueryRows } from "@/components/queries/list-row";
import type { ApiApplication, ApiLoan } from "@/lib/api/lending";
import {
  dateText,
  monthsText,
  nairaText,
  stateWord,
} from "@/lib/lending/words";
import { ClearanceLetterDialog } from "./clearance-letter-dialog";
import { InstalmentTimeline, LoanFacts } from "./repayment-view";

/**
 * Every application the person has made, newest first. A row says who, how much, where it
 * ended up and when; the whole row opens "Loan details" in a drawer (the repayment, the terms,
 * the pay it was worked out from, and the lender's reason if it was not approved).
 */

type Entry = {
  application: ApiApplication;
  loan: ApiLoan | null;
};

function entriesOf(applications: ApiApplication[], loans: ApiLoan[]): Entry[] {
  return [...applications]
    .sort(
      (a, b) =>
        new Date(b.appliedAt).getTime() - new Date(a.appliedAt).getTime(),
    )
    .map((application) => ({
      application,
      loan: loans.find((l) => l.applicationId === application.id) ?? null,
    }));
}

export function HistoryList({
  applications,
  loans,
}: {
  applications: ApiApplication[];
  loans: ApiLoan[];
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const entries = entriesOf(applications, loans);
  const open = entries.find((e) => e.application.id === openId) ?? null;

  if (entries.length === 0) {
    return (
      <EmptyState
        compact
        title="No loans yet"
        description="Your applications and loans will be listed here."
      />
    );
  }

  return (
    <>
      <QueryRows label="Loan history" className="overflow-hidden">
        {entries.map(({ application, loan }) => (
          <li key={application.id}>
            <button
              type="button"
              onClick={() => setOpenId(application.id)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-sunken focus-visible:bg-sunken focus-visible:outline-none"
            >
              <span className="min-w-0 flex-1">
                <span className="block break-words text-body-sm text-ink">
                  {application.lender},{" "}
                  <span className="tabular">
                    {nairaText(
                      loan
                        ? loan.principalKobo
                        : application.requestedAmountKobo,
                    )}
                  </span>
                </span>
                <span className="mt-0.5 block text-meta text-muted">
                  {dateText(application.appliedAt)}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2 text-body-sm text-muted">
                {stateWord(application, loan)}
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 text-faint"
                />
              </span>
            </button>
          </li>
        ))}
      </QueryRows>

      <Drawer
        open={open !== null}
        onClose={() => setOpenId(null)}
        title="Loan details"
        size="md"
      >
        {open ? <Details entry={open} /> : null}
      </Drawer>
    </>
  );
}

function Details({ entry }: { entry: Entry }) {
  const { application, loan } = entry;
  const salary = application.salaryUsed;
  const [letterOpen, setLetterOpen] = useState(false);
  return (
    <div className="flex flex-col gap-6">
      <DrawerSection title={application.lender}>
        <p className="text-body-sm text-ink">
          {stateWord(application, loan)}
          {loan?.closedAt ? `, ${dateText(loan.closedAt)}` : ""}
          {!loan &&
          application.status === "EXPIRED" &&
          application.offerExpiresAt
            ? `, ${dateText(application.offerExpiresAt)}`
            : ""}
        </p>
        {!loan ? (
          <p className="mt-1 text-body-sm text-muted">
            Asked for {nairaText(application.requestedAmountKobo)} over{" "}
            {monthsText(application.termMonths)}.
          </p>
        ) : null}
        {application.status === "DECLINED" && application.declineReason ? (
          <p className="mt-2 text-body-sm text-ink">
            {application.declineReason}
          </p>
        ) : null}
      </DrawerSection>

      {loan ? (
        <DrawerSection title="Repayment">
          <InstalmentTimeline loan={loan} />
          <p className="mt-3 text-body-sm text-muted">
            Still to repay: {nairaText(loan.outstandingKobo)}
          </p>
          {loan.status === "SETTLED" ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                className="mt-3"
                onClick={() => setLetterOpen(true)}
              >
                Clearance letter
              </Button>
              <ClearanceLetterDialog
                open={letterOpen}
                onClose={() => setLetterOpen(false)}
                loanId={loan.id}
              />
            </>
          ) : null}
        </DrawerSection>
      ) : null}

      {loan ? (
        <DrawerSection title="Terms">
          <LoanFacts loan={loan} application={null} />
        </DrawerSection>
      ) : null}

      {loan?.consentText ? (
        <DrawerSection title="What you agreed to">
          <p className="text-body-sm text-body">{loan.consentText}</p>
        </DrawerSection>
      ) : null}

      <DrawerSection title="Pay it was worked out from">
        {salary ? (
          <dl className="divide-y divide-line">
            {[
              ["Net pay a month", nairaText(salary.netPayKobo)],
              [
                "Already taken each month",
                nairaText(salary.existingMonthlyDeductionsKobo),
              ],
              ["Most a month could repay", nairaText(salary.limitKobo)],
              ["Months on payroll", String(salary.monthsOnPayroll)],
            ].map(([term, value]) => (
              <div
                key={term}
                className="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0"
              >
                <dt className="text-meta text-muted">{term}</dt>
                <dd className="tabular text-right text-body-sm text-ink">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-body-sm text-muted">
            No salary was recorded for this application.
          </p>
        )}
      </DrawerSection>
    </div>
  );
}
