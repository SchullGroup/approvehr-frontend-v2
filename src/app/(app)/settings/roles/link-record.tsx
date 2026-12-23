"use client";

import { useState } from "react";
import { Field, FieldRow, Input, Modal, Picker } from "@/components/ui";
import { koboFromDecimal } from "@/lib/api/payroll";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import type { UnlinkedAccountsState } from "@/lib/store/invites";
import { fullName } from "@/lib/types";
import { DialogActions, refusalText } from "../setting-rows";

/**
 * Saying whose staff record a sign-in belongs to, or making one.
 *
 * An account with no record is real and correct for somebody who is not staff
 * (`bulkSendByEmail` makes them on purpose), but nothing ever prompted HR to say
 * which of the rest genuinely *are*, so they looked like missing people. The tool
 * on an employee's own page (`link-existing-account.tsx`) starts from the record
 * and picks a sign-in; these start from the sign-in.
 */
type Account = { userId: string; name: string; email: string };

export function LinkRecordDialog({
  account,
  state,
  open,
  onClose,
}: {
  account: Account;
  state: UnlinkedAccountsState;
  open: boolean;
  onClose: () => void;
}) {
  const directory = useEmployeeDirectory({ pageSize: 200 });
  const [employeeId, setEmployeeId] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setRefused(null);
    try {
      await state.link(account.userId, employeeId);
      onClose();
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Whose record is ${account.name}?`}
      footer={
        <DialogActions
          refused={refused}
          busy={busy}
          disabled={!employeeId}
          label="Link"
          onCancel={onClose}
          onSave={() => void submit()}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Staff record" required>
          <Picker
            value={employeeId}
            onChange={setEmployeeId}
            placeholder={directory.loading ? "Loading…" : "Choose somebody"}
            loading={directory.loading}
            options={directory.employees.map((e) => ({
              value: e.id,
              label: fullName(e),
              hint: e.jobTitle,
            }))}
          />
        </Field>
        <p className="text-body-sm text-muted">
          {account.name} ({account.email}) will see this record&rsquo;s
          documents, leave and payslips as their own.
        </p>
      </div>
    </Modal>
  );
}

/** The create side — the minimal fields the single-employee form itself
 *  refuses to save without. Nothing here asks for pension, tax or bank
 *  details: those stay behind their own feature flags on the record once it
 *  exists, exactly as they would for anybody added through `/people/new`. */
export function CreateRecordDialog({
  account,
  state,
  open,
  onClose,
}: {
  account: Account;
  state: UnlinkedAccountsState;
  open: boolean;
  onClose: () => void;
}) {
  /* Starts from the name on the sign-in, which is usually right. */
  const [firstName, setFirstName] = useState(account.name.split(" ")[0] ?? "");
  const [lastName, setLastName] = useState(
    account.name.split(" ").slice(1).join(" "),
  );
  const [jobTitle, setJobTitle] = useState("");
  const [startDate, setStartDate] = useState("");
  const [grossMonthly, setGrossMonthly] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const canSubmit =
    firstName.trim() !== "" &&
    lastName.trim() !== "" &&
    jobTitle.trim() !== "" &&
    startDate !== "";

  async function submit() {
    setBusy(true);
    setRefused(null);
    try {
      await state.createEmployee(account.userId, {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        jobTitle: jobTitle.trim(),
        startDate,
        ...(grossMonthly.trim()
          ? { grossMonthlyKobo: koboFromDecimal(grossMonthly.trim()) }
          : {}),
      });
      onClose();
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`A staff record for ${account.name}`}
      footer={
        <DialogActions
          refused={refused}
          busy={busy}
          disabled={!canSubmit}
          label="Create"
          onCancel={onClose}
          onSave={() => void submit()}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <FieldRow phone="pair">
          <Field label="First name" required>
            <Input
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
          </Field>
          <Field label="Last name" required>
            <Input
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </Field>
        </FieldRow>
        <Field label="Job title" required>
          <Input
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
          />
        </Field>
        <FieldRow>
          <Field label="Start date" required>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </Field>
          <Field label="Monthly gross" optional>
            <Input
              type="number"
              min={0}
              value={grossMonthly}
              onChange={(e) => setGrossMonthly(e.target.value)}
              placeholder="₦"
            />
          </Field>
        </FieldRow>
        <p className="text-body-sm text-muted">
          The work email stays {account.email}, which they sign in with.
        </p>
      </div>
    </Modal>
  );
}
