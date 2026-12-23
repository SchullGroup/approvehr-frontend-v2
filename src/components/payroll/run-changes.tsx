"use client";

import { useState } from "react";
import {
  Avatar,
  Button,
  Card,
  CardBody,
  CardHeader,
  DonutChart,
  Modal,
  StackedBar,
} from "@/components/ui";
import { formatMoney } from "@/components/ui/money-format";
import {
  formatKobo,
  naira,
  periodLabel,
  type PayrollRun,
  type Payslip,
} from "@/lib/api/payroll";
import {
  changesSince,
  type PayChange,
  type RunChanges,
} from "@/lib/payroll/run-stage";

const plural = (n: number, one: string, many: string) =>
  `${String(n)} ${n === 1 ? one : many}`;

const signed = (kobo: number) =>
  kobo > 0 ? `+${formatKobo(kobo)}` : formatKobo(kobo);

/** "1 joined, 2 left, 3 paid differently", or null when nothing moved. */
export function changesLine(changes: RunChanges): string | null {
  const parts = [
    changes.joined.length > 0 && `${String(changes.joined.length)} joined`,
    changes.left.length > 0 && `${String(changes.left.length)} left`,
    changes.changed.length > 0 &&
      plural(changes.changed.length, "pay change", "pay changes"),
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(", ") : null;
}

/** What is different from the month before. */
export function RunChangesCard({
  payslips,
  before,
  beforePeriod,
}: {
  payslips: readonly Payslip[];
  before: readonly Payslip[];
  beforePeriod: string;
}) {
  const [open, setOpen] = useState(false);
  const changes = changesSince(payslips, before);
  const line = changesLine(changes);
  const since = periodLabel(beforePeriod);

  return (
    <Card>
      <CardBody className="flex h-full flex-col justify-between gap-4">
        <div>
          <h3 className="text-body-sm text-muted">Since {since}</h3>
          <p className="tabular mt-1 text-h4 text-ink">
            {line ? signed(changes.netDeltaKobo) : "No change"}
          </p>
        </div>
        {line && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className="flex -space-x-1">
                {[...changes.joined, ...changes.left, ...changes.changed]
                  .slice(0, 3)
                  .map((row) => (
                    <span
                      key={row.employeeId}
                      className="rounded-full ring-2 ring-surface"
                    >
                      <Avatar name={row.name} size="sm" />
                    </span>
                  ))}
              </span>
              <p className="text-body-sm text-body">{line}</p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
              See who
            </Button>
          </div>
        )}
      </CardBody>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Since ${since}`}
        size="lg"
        footer={<Button onClick={() => setOpen(false)}>Done</Button>}
      >
        <div className="flex flex-col gap-6">
          <ChangeList title="Joined" rows={changes.joined} />
          <ChangeList title="Left" rows={changes.left} />
          <ChangeList title="Pay changed" rows={changes.changed} />
        </div>
      </Modal>
    </Card>
  );
}

function ChangeList({
  title,
  rows,
}: {
  title: string;
  rows: readonly PayChange[];
}) {
  if (rows.length === 0) return null;
  return (
    <section>
      <h4 className="mb-1 text-body-sm font-semibold text-ink">{title}</h4>
      <ul className="divide-y divide-line">
        {rows.map((row) => (
          <li key={row.employeeId} className="flex items-center gap-3 py-2.5">
            <Avatar name={row.name} size="sm" />
            <span className="min-w-0 flex-1 truncate text-body-sm font-medium text-ink">
              {row.name}
            </span>
            <span className="tabular shrink-0 text-right text-body-sm text-ink">
              {row.beforeKobo !== null && row.afterKobo !== null ? (
                <>
                  {signed(row.afterKobo - row.beforeKobo)}
                  <span className="block text-meta text-muted">
                    {formatKobo(row.beforeKobo)} → {formatKobo(row.afterKobo)}
                  </span>
                </>
              ) : (
                formatKobo(row.afterKobo ?? row.beforeKobo ?? 0)
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Where a payroll's whole cost goes. Only the parts it has. */
export function costParts(
  run: Pick<
    PayrollRun,
    | "grossKobo"
    | "netKobo"
    | "payeKobo"
    | "pensionEmployeeKobo"
    | "pensionEmployerKobo"
    | "nhfKobo"
  >,
): { label: string; value: number }[] {
  const other =
    run.grossKobo -
    run.netKobo -
    run.payeKobo -
    run.pensionEmployeeKobo -
    run.nhfKobo;
  return [
    { label: "Staff", value: run.netKobo },
    { label: "PAYE", value: run.payeKobo },
    {
      label: "Pension",
      value: run.pensionEmployeeKobo + run.pensionEmployerKobo,
    },
    { label: "NHF", value: run.nhfKobo },
    { label: "Other deductions", value: other },
  ].filter((part) => part.value > 0);
}

export function RunCostCard({ run }: { run: PayrollRun }) {
  return (
    <Card>
      <CardBody className="flex flex-col gap-4">
        <div>
          <h3 className="text-body-sm text-muted">Total cost</h3>
          <p className="tabular mt-1 text-h4 text-ink">
            {formatKobo(run.totalCostKobo)}
          </p>
        </div>
        <StackedBar
          segments={costParts(run)}
          total={run.totalCostKobo}
          format={formatKobo}
          caption="Where the cost of this payroll goes"
        />
      </CardBody>
    </Card>
  );
}

/** The same split as a ring, for the payroll home. */
export function RunCostRing({ run }: { run: PayrollRun }) {
  return (
    <Card>
      <CardHeader title={`${periodLabel(run.period)} cost`} />
      <CardBody>
        <DonutChart
          points={costParts(run)}
          format={formatKobo}
          caption="Where the cost of this payroll goes"
          centre={{
            value: formatMoney(naira(run.totalCostKobo), "NGN", {
              compact: true,
            }),
            label: "total",
          }}
        />
      </CardBody>
    </Card>
  );
}
