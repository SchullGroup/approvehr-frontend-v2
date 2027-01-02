"use client";

import { useState } from "react";
import { Button, Field, Input, Switch } from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { ApiError } from "@/lib/api/client";
import { useCan } from "@/lib/permissions";
import type { EmployeePatch } from "@/lib/store/employees-api";
import type { Employee } from "@/lib/types";

/**
 * Whether somebody is paid through payroll, and the one place to say they are not.
 *
 * The company's own administrator, a director who draws nothing and a consultant paid elsewhere are
 * real people with real records and no salary. Without this they were a missing-bank-account blocker
 * on every payroll run, a line in "N people cannot be paid yet" every month, and one more on the staff
 * count. Switching it on is **permanent and set by hand**: nothing flags anybody automatically, not
 * even the account a company was created with.
 *
 * What it changes, said once here and in the card: payroll leaves them out of every run with no
 * warning, and they stop counting in "On the payroll", in missing-details counts and in the setup
 * checklist. What it does not change: they stay in the directory with a tag, can still sign in, and
 * keep their leave, attendance and performance.
 *
 * "Member of staff" sits above it and is wider: switched off, the record leaves every staff list and
 * count, payroll included, and the directory finds it again under "Not staff". For a sign-in that
 * needed a record and is nobody's job, such as the company's admin login.
 *
 * Shown to anybody who may edit records, and to anybody it is true of (so the person themselves, and
 * people who can only read the record, see why nothing is asked of them). A person paid through
 * payroll who cannot edit records sees nothing: there is nothing to say and nothing to press.
 *
 * `onSave` is the caller's, for the same reason as `EditableSection`'s: whether the write goes to the
 * API or to the demo's local store is a decision the page holds. It may reject, and the message is
 * shown.
 */
export function PayrollStatusCard({
  employee,
  onSave,
  self = false,
  children,
}: {
  employee: Employee;
  onSave: (patch: EmployeePatch) => Promise<unknown>;
  /** The reader is looking at their own record, so the sentences say "you" and not "they". */
  self?: boolean;
  /** Another exception for the same person, as a second row. */
  children?: React.ReactNode;
}) {
  const canEdit = useCan("EDIT_RECORDS");
  const notPaid = employee.notOnPayroll === true;
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState(employee.notOnPayrollReason ?? "");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  if (!canEdit && (!notPaid || employee.notStaff)) return null;

  const save = async (patch: EmployeePatch) => {
    setBusy(true);
    setRefused(null);
    try {
      await onSave(patch);
      setEditing(false);
    } catch (error) {
      setRefused(
        error instanceof ApiError
          ? error.message
          : "That was not saved. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  const open = () => {
    setReason(employee.notOnPayrollReason ?? "");
    setEditing(true);
  };

  return (
    <LedgerSection title="Payroll">
      {canEdit && (
        <div className="border-t border-line py-3">
          <Switch
            label="Member of staff"
            description={
              self
                ? "Off leaves you out of every staff list and count. You can still sign in."
                : "Off leaves them out of every staff list and count. They can still sign in."
            }
            checked={!employee.notStaff}
            disabled={busy}
            onChange={(event) => void save({ notStaff: !event.target.checked })}
          />
          {employee.notStaff && refused && (
            <p role="alert" className="mt-3 text-body-sm text-ink">
              {refused}
            </p>
          )}
        </div>
      )}
      {!employee.notStaff && (
        <div className="border-y border-line py-3">
          {editing ? (
            <div className="flex max-w-lg flex-col gap-4">
              <Field
                label={`Why ${self ? "are you" : "are they"} not paid through payroll?`}
                optional
              >
                <Input
                  value={reason}
                  maxLength={200}
                  placeholder="Company administrator"
                  onChange={(e) => setReason(e.target.value)}
                />
              </Field>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="accent"
                  disabled={busy}
                  onClick={() =>
                    void save({
                      notOnPayroll: true,
                      notOnPayrollReason: reason.trim(),
                    })
                  }
                >
                  {notPaid ? "Save" : "Leave off payroll"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <div className="min-w-0 text-body-sm">
                <p className="font-medium text-ink">
                  {notPaid ? "Not paid through payroll" : "On every payroll"}
                </p>
                {notPaid && employee.notOnPayrollReason && (
                  <p className="mt-0.5 text-muted">
                    {employee.notOnPayrollReason}
                  </p>
                )}
              </div>
              {canEdit && notPaid && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="ghost" onClick={open}>
                    Edit reason
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void save({ notOnPayroll: false, notOnPayrollReason: "" })
                    }
                  >
                    Pay through payroll again
                  </Button>
                </div>
              )}
              {canEdit && !notPaid && (
                <Button size="sm" variant="outline" onClick={open}>
                  Not paid through payroll
                </Button>
              )}
            </div>
          )}
          {refused && (
            <p role="alert" className="mt-3 text-body-sm text-ink">
              {refused}
            </p>
          )}
        </div>
      )}
      {/* Payroll never reads somebody who is not staff, so its other
          exceptions are not asked about either. */}
      {children && !employee.notStaff && (
        <div className="border-b border-line py-3">{children}</div>
      )}
    </LedgerSection>
  );
}
