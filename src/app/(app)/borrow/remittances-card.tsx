"use client";

import { useEffect, useState } from "react";
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  Callout,
  Money,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { lendingApi, nairaOf, type ApiRemittance } from "@/lib/api/lending";
import { useCan } from "@/lib/permissions";

/**
 * What the company owes each lender for a payroll run, and whether it has arrived.
 *
 * Shown to people who run or approve payroll. It names the lender and the amounts only:
 * a lender's reasons for a decision are never on it.
 */
export function RemittancesCard() {
  const canRun = useCan("RUN_PAYROLL");
  const canApprove = useCan("APPROVE_PAYROLL");
  if (!canRun && !canApprove) return null;
  return <RemittancesList />;
}

const STATUS_TEXT: Record<ApiRemittance["status"], string> = {
  EXPECTED: "Not paid yet",
  PART_RECEIVED: "Part paid",
  RECEIVED: "Paid",
  SETTLED: "Settled",
  DISPUTED: "In dispute",
};

function RemittancesList() {
  const [rows, setRows] = useState<ApiRemittance[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    lendingApi
      .remittances()
      .then((next) => {
        if (current) setRows(next);
      })
      .catch((caught: unknown) => {
        if (current) {
          setProblem(
            caught instanceof ApiError
              ? caught.message
              : "Could not load remittances.",
          );
        }
      });
    return () => {
      current = false;
    };
  }, []);

  return (
    <Card>
      <CardHeader
        level={2}
        title="Money owed to lenders"
        description="What each payroll run takes from staff pay for a lender, and whether the company has paid it across."
      />
      <CardBody>
        {problem ? (
          <Callout tone="danger" title="Could not load">
            {problem}
          </Callout>
        ) : null}
        {rows && rows.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            Nothing is owed to a lender.
          </p>
        ) : null}
        {rows && rows.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {rows.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3 last:border-b-0"
              >
                <div>
                  <p className="font-medium">
                    {row.lender}, {row.period}
                  </p>
                  <p className="text-sm text-[var(--muted)]">
                    Due {row.dueDate}
                    {row.late ? " · late" : ""} · reference {row.reference}
                  </p>
                </div>
                <div className="text-right text-sm">
                  <Money amount={nairaOf(row.expectedKobo)} />
                  <div className="mt-1">
                    <Badge>{STATUS_TEXT[row.status]}</Badge>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </CardBody>
    </Card>
  );
}
