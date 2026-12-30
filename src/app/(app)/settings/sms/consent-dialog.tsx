"use client";

import { useMemo, useState } from "react";
import { Button, Field, Input, Modal, Picker } from "@/components/ui";
import { Refusal } from "@/components/settings/setting-rows";
import { ApiError } from "@/lib/api/client";
import {
  EVIDENCE_MAX,
  EVIDENCE_MIN,
  EVIDENCE_PROBLEM,
  smsApi,
  type ApiSmsChange,
} from "@/lib/api/sms";
import { useEmployeeDirectory } from "@/lib/store/employees-api";

/**
 * HR records consent that a signed form backs.
 *
 * There is no verbal option on purpose: consent that cannot be shown later is
 * not consent, so where the form is filed is required and is kept with it.
 *
 * It cannot undo an opt-out the employee made. The API refuses that, and the
 * refusal is shown here in its own sentence, beside the field it is about when it
 * names one.
 */

export type ConsentTarget = { id: string; name: string };

export function RecordConsentDialog({
  open,
  target,
  onClose,
  onDone,
}: {
  open: boolean;
  /** Fixed when opened from a row, absent when HR is to choose. */
  target: ConsentTarget | null;
  onClose: () => void;
  onDone: (result: ApiSmsChange) => void;
}) {
  const [chosen, setChosen] = useState("");
  const [phone, setPhone] = useState("");
  const [evidence, setEvidence] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ApiError | null>(null);

  const employeeId = target?.id ?? chosen;
  const trimmedEvidence = evidence.trim();
  /* Said as soon as there is something short to say it about, and not on an empty
     box that nobody has touched. */
  const evidenceShort =
    trimmedEvidence.length > 0 && trimmedEvidence.length < EVIDENCE_MIN;
  const ready = employeeId !== "" && trimmedEvidence.length >= EVIDENCE_MIN;

  async function submit() {
    if (!ready) return;
    setBusy(true);
    setProblem(null);
    try {
      const phoneNumber = phone.trim();
      onDone(
        await smsApi.recordConsent(employeeId, {
          ...(phoneNumber ? { phone: phoneNumber } : {}),
          evidence: trimmedEvidence,
        }),
      );
    } catch (error) {
      setProblem(
        error instanceof ApiError
          ? error
          : new ApiError(0, "unknown", "Something went wrong. Try again."),
      );
      setBusy(false);
    }
  }

  const general =
    problem && problem.fieldErrors.length === 0 ? problem.message : null;
  const evidenceError =
    problem?.messageFor("evidence") ??
    (evidenceShort ? EVIDENCE_PROBLEM : null);
  const phoneError = problem?.messageFor("phone") ?? null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        target ? `Record written consent for ${target.name}` : "Record consent"
      }
      description="Only when you hold a signed form."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={!ready}
            onClick={() => void submit()}
          >
            Record consent
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {!target && <EmployeeField value={chosen} onChange={setChosen} />}

        <Field
          label="Where the signed form is filed"
          help="A form number or a folder, for example HR/TEXT/0042. It stays with the consent record."
          {...(evidenceError ? { error: evidenceError } : {})}
        >
          <Input
            value={evidence}
            maxLength={EVIDENCE_MAX}
            onChange={(event) => setEvidence(event.currentTarget.value)}
          />
        </Field>

        <Field
          label="Mobile number"
          optional
          help="Leave it empty to use the number on their record."
          {...(phoneError ? { error: phoneError } : {})}
        >
          <Input
            type="tel"
            autoComplete="off"
            inputMode="tel"
            value={phone}
            onChange={(event) => setPhone(event.currentTarget.value)}
          />
        </Field>

        <Refusal>{general}</Refusal>
      </div>
    </Modal>
  );
}

/**
 * Who, when HR is choosing.
 *
 * Its own component so the directory is only asked for when there is a choice to
 * make: from a row the person is already known, and a request for two hundred
 * names to fill a picker nobody sees would be waste. The first two hundred are what
 * the directory hook hands back; the picker filters those, which is the same limit
 * the documents screen works to.
 */
function EmployeeField({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const { employees, loading } = useEmployeeDirectory({ pageSize: 200 });
  const options = useMemo(
    () =>
      employees.map((employee) => ({
        value: employee.id,
        label: `${employee.firstName} ${employee.lastName}`,
        hint: employee.jobTitle
          ? `${employee.employeeNo}, ${employee.jobTitle}`
          : employee.employeeNo,
      })),
    [employees],
  );
  return (
    <Field label="Employee">
      <Picker
        value={value}
        onChange={onChange}
        options={options}
        loading={loading}
        placeholder="Choose a person"
        searchable
      />
    </Field>
  );
}
