"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Callout, Field, Input, Spinner } from "@/components/ui";
import { LineTypePicker } from "@/components/payroll/line-type-picker";
import { ApiError } from "@/lib/api/client";
import { formatKobo, type AdjustmentLine } from "@/lib/api/payroll";
import {
  amountFrom,
  amountText,
  koboFrom,
  type LineKind,
} from "@/lib/payroll/line-types";
import { useLineTypes } from "@/lib/payroll/use-line-types";
import { usePayrollActions } from "@/lib/store/payroll";
import { BackToPayslip, FormFooter, TOUCH } from "./drawer-parts";

/**
 * One person's bonuses, or their one-off deductions, on this payroll.
 *
 * Pick what it is, and its usual amount is filled in if it has one. Several lines
 * stay several lines, each with its own name on the payslip.
 *
 * Saved whole, once: `setLines` replaces every line of the kind, so two added,
 * one edited and one removed is one save that works or does not.
 */
export function LinesEditor({
  runId,
  employeeId,
  name,
  kind,
  before,
  onBack,
  onSaved,
}: {
  runId: string;
  employeeId: string;
  name: string;
  kind: LineKind;
  /** Shown under the way back and above the typed lines. */
  before?: React.ReactNode;
  onBack: () => void;
  /** The run was rebuilt. The wizard re-reads it. */
  onSaved: (summary: string) => void;
}) {
  /* Destructured: `usePayrollActions()` is a new object every render, and an
     effect depending on it would wipe what somebody has just typed. */
  const { adjustmentLines, setLines } = usePayrollActions();
  const { types, remember } = useLineTypes(kind);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  /** Save was pressed with something still missing, so say what. */
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const lines = await adjustmentLines(runId, employeeId);
        if (cancelled) return;
        const existing = kind === "bonus" ? lines.bonuses : lines.deductions;
        setRows(existing.length > 0 ? existing.map(toRow) : [blank()]);
      } catch (error) {
        if (cancelled) return;
        setFailed(
          error instanceof ApiError
            ? error.message
            : "Those lines could not be read.",
        );
        setRows([blank()]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [adjustmentLines, runId, employeeId, kind]);

  const noun = kind === "bonus" ? "bonus" : "deduction";
  const filled = rows.filter((row) => koboFrom(row.amount) !== null);
  const total = filled.reduce(
    (sum, row) => sum + (koboFrom(row.amount) ?? 0),
    0,
  );
  /* Named but with no amount. An untouched row is just dropped. */
  const missing = (row: Row) =>
    koboFrom(row.amount) === null &&
    (row.name.trim() !== "" || row.amount.trim() !== "");

  const change = (key: string, next: Partial<Row>) =>
    setRows((was) =>
      was.map((row) => (row.key === key ? { ...row, ...next } : row)),
    );

  function pick(row: Row, next: string) {
    const usual = types.find((type) => type.name === next)?.amountKobo;
    change(row.key, {
      name: next,
      /* Only into an empty box: an amount somebody typed is theirs. */
      ...(usual && row.amount.trim() === ""
        ? { amount: amountFrom(usual) }
        : {}),
    });
  }

  async function save() {
    setChecked(true);
    if (rows.some(missing)) return;
    setSaving(true);
    setFailed(null);
    try {
      const result = await setLines(runId, {
        employeeId,
        kind,
        lines: filled.map((row) => {
          const amountKobo = koboFrom(row.amount) ?? 0;
          const reason = row.name.trim();
          return reason ? { amountKobo, reason } : { amountKobo };
        }),
      });
      void remember(filled.map((row) => row.name.trim()).filter(Boolean));
      onSaved(
        filled.length === 0
          ? `${name}'s ${noun} removed`
          : `${name}: ${formatKobo(result.totalKobo)} ${noun}`,
      );
    } catch (error) {
      setFailed(
        error instanceof ApiError
          ? error.message
          : `That ${noun} could not be saved.`,
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flow-root -mb-5">
      <BackToPayslip onBack={onBack} disabled={saving} />

      {before}

      {loading ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {failed && (
            <Callout tone="danger" title="Nothing was saved">
              {failed}
            </Callout>
          )}

          {rows.map((row, at) => (
            <div
              key={row.key}
              role="group"
              aria-label={`Line ${String(at + 1)}`}
              className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,140px)_auto] sm:items-start sm:border-0 sm:p-0"
            >
              <Field
                label={kind === "bonus" ? "Bonus" : "Deduction"}
                hideLabel={at !== 0}
              >
                <LineTypePicker
                  kind={kind}
                  types={types}
                  value={row.name}
                  className="max-sm:h-11"
                  onChange={(next) => pick(row, next)}
                />
              </Field>
              <Field
                label="Amount"
                hideLabel={at !== 0}
                error={checked && missing(row) ? "How much is it?" : undefined}
              >
                <Input
                  inputMode="decimal"
                  placeholder="₦0"
                  value={row.amount}
                  className="tabular max-sm:h-11"
                  onChange={(event) =>
                    change(row.key, { amount: amountText(event.target.value) })
                  }
                />
              </Field>
              <div className={at === 0 ? "sm:pt-7" : undefined}>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove line ${String(at + 1)}`}
                  className="max-sm:min-h-11 max-sm:w-full"
                  onClick={() =>
                    setRows((was) => {
                      const left = was.filter((other) => other.key !== row.key);
                      return left.length > 0 ? left : [blank()];
                    })
                  }
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                  <span className="sm:sr-only">Remove this line</span>
                </Button>
              </div>
            </div>
          ))}

          {rows.length < MAX_LINES && (
            <div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className={TOUCH}
                onClick={() => setRows((was) => [...was, blank()])}
              >
                <Plus aria-hidden="true" className="size-4" />
                Add another
              </Button>
            </div>
          )}
        </div>
      )}

      <FormFooter
        summary={
          total > 0 ? (
            <span className="tabular font-medium text-ink">
              {formatKobo(total)}
            </span>
          ) : undefined
        }
      >
        <Button
          type="button"
          variant="ghost"
          className={TOUCH}
          onClick={onBack}
          disabled={saving}
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="accent"
          className={TOUCH}
          loading={saving}
          disabled={saving || loading}
          onClick={() => void save()}
        >
          Save
        </Button>
      </FormFooter>
    </div>
  );
}

/** The API's own ceiling (`linesSchema`). A typo guard, not a policy. */
const MAX_LINES = 20;

type Row = {
  /** Stable across edits; the array index is not. */
  key: string;
  name: string;
  /** As typed. */
  amount: string;
};

let counter = 0;

function blank(): Row {
  counter += 1;
  return { key: `new-${String(counter)}`, name: "", amount: "" };
}

function toRow(line: AdjustmentLine): Row {
  return {
    key: line.id,
    name: line.reason ?? "",
    amount: amountFrom(line.amountKobo),
  };
}
