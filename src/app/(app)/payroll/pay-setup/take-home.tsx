"use client";

import {
  Card,
  CardBody,
  CardHeader,
  DescriptionList,
  Money,
  Skeleton,
} from "@/components/ui";
import { naira, wasDeducted, type StatutoryOperation } from "@/lib/api/payroll";
import type { PayrollSettings } from "@/lib/payroll/settings";
import { quoteSettingsFrom, usePayslipQuote } from "@/lib/store/payslip-quote";

/** ₦1,000,000 a month, in kobo. A round figure makes the rates readable. */
export const EXAMPLE_GROSS_KOBO = 1_000_000_00;

/**
 * What somebody on ₦1,000,000 a month takes home under these settings, saved
 * or not. Worked out by the payroll engine on the server and nowhere else, so
 * with no answer there is no figure.
 */
export function useTakeHome(settings: PayrollSettings, ask = true) {
  const { quote, loading, error, available } = usePayslipQuote(
    ask
      ? {
          grossMonthlyKobo: EXAMPLE_GROSS_KOBO,
          settings: quoteSettingsFrom(settings),
        }
      : null,
  );
  return { quote, slip: quote?.slip ?? null, loading, error, available };
}

/** Under a rule being changed: what the change does to a payslip. */
export function TakeHomeLine({
  settings,
  valid,
}: {
  settings: PayrollSettings;
  /** Settings that cannot be saved are not asked about. */
  valid: boolean;
}) {
  const { slip, available } = useTakeHome(settings, valid);
  if (!available || !valid) return null;
  return (
    <div className="border-t border-line pt-4 text-body-sm text-muted">
      On <Money amount={naira(EXAMPLE_GROSS_KOBO)} decimals /> a month, somebody
      takes home{" "}
      {slip ? (
        <span className="font-medium text-ink">
          <Money amount={naira(slip.netKobo)} decimals />
        </span>
      ) : (
        <Skeleton className="inline-block h-4 w-24 align-middle" />
      )}
    </div>
  );
}

/** The deductions this employer does not operate, named. */
function notDeducted(operates: StatutoryOperation | undefined): string[] {
  return (
    [
      ["pension", "pension"],
      ["nhf", "National Housing Fund"],
      ["paye", "PAYE"],
    ] as const
  )
    .filter(([key]) => !wasDeducted(operates, key))
    .map(([, label]) => label);
}

/** What the settings beside it do to one round salary, on the page while they are changed. */
export function PayslipPreview({ settings }: { settings: PayrollSettings }) {
  const { quote, slip, available, error } = useTakeHome(settings);
  const amount = (kobo: number) => <Money amount={naira(kobo)} decimals />;
  /* A deduction this employer does not operate is left out, not ₦0.00.
     `operates` is the API's own statement of which of the three ran, and the
     two claims are different: ₦0.00 says tax was worked out and came to
     nothing, absent says this employer does not deduct it. */
  const off = slip ? notDeducted(slip.operates) : [];
  /* A salary that is all basic is not split, so there is nothing to list. */
  const parts = slip
    ? (
        [
          ["Basic", slip.basicKobo],
          ["Housing", slip.housingKobo],
          ["Transport", slip.transportKobo],
        ] as const
      ).filter(([, kobo]) => kobo > 0)
    : [];
  if (!available || error) return null;
  return (
    <Card>
      <CardHeader
        level={2}
        title="Preview"
        description={
          <>
            <Money amount={naira(EXAMPLE_GROSS_KOBO)} /> a month
          </>
        }
      />
      <CardBody>
        {slip ? (
          <div className="flex flex-col gap-5">
            <DescriptionList
              layout="rows"
              items={[
                ...(parts.length > 1
                  ? parts.map(([term, kobo]) => ({ term, value: amount(kobo) }))
                  : []),
                {
                  term: "Gross pay",
                  value: (
                    <span className="font-semibold">
                      {amount(slip.grossKobo)}
                    </span>
                  ),
                },
                ...(wasDeducted(slip.operates, "pension")
                  ? [
                      {
                        term: "Pension",
                        value: amount(-slip.pensionEmployeeKobo),
                      },
                    ]
                  : []),
                ...(wasDeducted(slip.operates, "nhf")
                  ? [
                      {
                        term: "National Housing Fund",
                        value: amount(-slip.nhfKobo),
                      },
                    ]
                  : []),
                ...(wasDeducted(slip.operates, "paye")
                  ? [{ term: "PAYE", value: amount(-slip.payeKobo) }]
                  : []),
                {
                  term: "Take-home",
                  value: (
                    <span className="font-semibold">
                      {amount(slip.netKobo)}
                    </span>
                  ),
                },
              ]}
            />
            <div className="flex flex-col gap-1.5 text-body-sm text-muted">
              <p>Your own allowances and deductions are not in this.</p>
              {off.length > 0 && <p>Not deducted: {off.join(", ")}.</p>}
              {wasDeducted(slip.operates, "pension") && (
                <p>
                  The company also pays {amount(slip.pensionEmployerKobo)}{" "}
                  pension on top.
                </p>
              )}
              {/* Named rather than implied: the bands are statute and not a
                setting, so the reader can see which law answered. */}
              {wasDeducted(slip.operates, "paye") && (
                <p>
                  PAYE on {quote?.taxSchedule.citation.split("(")[0]?.trim()}
                  {quote?.taxSchedule.stale
                    ? ". Nobody has confirmed these bands cover this period."
                    : "."}
                </p>
              )}
            </div>
          </div>
        ) : (
          <Skeleton className="h-64 w-full" />
        )}
      </CardBody>
    </Card>
  );
}
