"use client";

import { useMemo } from "react";
import { Fact, Facts, LedgerSection, Money, Skeleton } from "@/components/ui";
import { QuoteWorkings } from "@/components/payroll/quote-workings";
import { naira, wasDeducted } from "@/lib/api/payroll";
import { usePayslipQuote } from "@/lib/store/payslip-quote";

/**
 * What this salary actually pays, worked out by the API.
 *
 * `POST /payroll/quote` with no settings block, so the figures come back on the
 * company's saved settings, which are the ones a real run will use. The declared
 * rent rides along, so somebody can see what declaring it is worth.
 *
 * There is no second copy of the engine in the browser: there was once, and it
 * quoted the wrong year's tax. With no API there is no figure and no section.
 */
export function FirstPayslip({
  grossKobo,
  annualRentKobo,
}: {
  grossKobo: number;
  annualRentKobo: number | null;
}) {
  const { quote, loading, error, available } = usePayslipQuote(
    useMemo(
      () => ({
        grossMonthlyKobo: grossKobo,
        ...(annualRentKobo === null ? {} : { variation: { annualRentKobo } }),
      }),
      [grossKobo, annualRentKobo],
    ),
  );
  const slip = quote?.slip ?? null;
  if (!available) return null;

  return (
    <LedgerSection title="First payslip">
      {loading || !slip ? (
        <div className="flex flex-col gap-2.5 border-t border-line pt-3">
          {error ? (
            <p className="text-body-sm text-muted">{error.message}</p>
          ) : (
            <>
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-2/3" />
              <span className="sr-only">Working out the first payslip</span>
            </>
          )}
        </div>
      ) : (
        <>
          <Facts>
            <Fact label="Gross">
              <Money amount={naira(slip.grossKobo)} decimals />
            </Fact>
            {/* A deduction the company does not operate has no row, rather than
                a zero that reads as a figure (U53). */}
            {wasDeducted(slip.operates, "pension") && (
              <Off label="Pension" kobo={slip.pensionEmployeeKobo} />
            )}
            {wasDeducted(slip.operates, "nhf") && (
              <Off label="NHF" kobo={slip.nhfKobo} />
            )}
            {wasDeducted(slip.operates, "paye") && (
              <Off label="PAYE" kobo={slip.payeKobo} />
            )}
            <Fact label="Take-home">
              <Money amount={naira(slip.netKobo)} decimals />
            </Fact>
            {slip.pensionEmployerKobo > 0 && (
              <Fact label="Pension you pay on top">
                <Money amount={naira(slip.pensionEmployerKobo)} decimals />
              </Fact>
            )}
          </Facts>
          <QuoteWorkings slip={slip} />
        </>
      )}
    </LedgerSection>
  );
}

/* To the kobo, as the run computes it: rounding here made the preview and the
   payslip disagree by 50 kobo (U53). */
function Off({ label, kobo }: { label: string; kobo: number }) {
  return (
    <Fact label={label}>
      <span className="font-normal text-body">
        {kobo > 0 ? "−" : null}
        <Money amount={naira(kobo)} decimals />
      </span>
    </Fact>
  );
}
