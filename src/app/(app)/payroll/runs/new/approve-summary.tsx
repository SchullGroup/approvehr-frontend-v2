import { formatKobo, type PayrollRunDetail } from "@/lib/api/payroll";
import { formatDay } from "@/lib/time";

/** The figures somebody is about to sign, and the one thing that cannot be undone. */
export function ApproveSummary({ run }: { run: PayrollRunDetail }) {
  const rows = [
    { label: "Net pay", value: formatKobo(run.netKobo) },
    { label: "People", value: String(run.employeeCount) },
    ...(run.excludedCount > 0
      ? [{ label: "Not on it", value: String(run.excludedCount) }]
      : []),
    { label: "Pay day", value: formatDay(run.payDate) },
  ];
  return (
    <div className="flex flex-col gap-4">
      <dl className="divide-y divide-line rounded-lg border border-line px-4">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-baseline justify-between gap-4 py-2.5"
          >
            <dt className="text-body-sm text-muted">{row.label}</dt>
            <dd className="tabular text-body-sm font-semibold text-ink">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-body-sm text-body">
        The figures cannot change after this. Nobody is paid yet.
      </p>
    </div>
  );
}
