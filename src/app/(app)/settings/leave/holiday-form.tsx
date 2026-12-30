"use client";

import { useState } from "react";
import { Button, Checkbox, Field, Input, Modal } from "@/components/ui";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import type { PublicHolidayRow } from "@/lib/api/leave";

/**
 * Adding or editing a public holiday.
 *
 * A date somebody has seen gazetted goes in confirmed, which is the default and
 * the API's. One that is only expected (both Eids, Mawlid) goes in unconfirmed,
 * and the box says what that costs, because pay acts on it straight away.
 *
 * Dates are strings the whole way: `type="date"` gives the `YYYY-MM-DD` the API
 * wants, and a round trip through local time is how a holiday lands on the day
 * before for anybody west of Lagos.
 *
 * The screen gives this a new `key` each time it opens.
 */
export function HolidayForm({
  holiday,
  open,
  onClose,
  onSave,
}: {
  /** Null when adding. */
  holiday: PublicHolidayRow | null;
  open: boolean;
  onClose: () => void;
  /** Rejects with the reason it was refused. */
  onSave: (body: {
    date: string;
    name: string;
    confirmed: boolean;
  }) => Promise<void>;
}) {
  const [date, setDate] = useState(holiday?.date ?? "");
  const [name, setName] = useState(holiday?.name ?? "");
  const [confirmed, setConfirmed] = useState(holiday?.confirmed ?? true);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const trimmed = name.trim();

  async function save() {
    setBusy(true);
    setRefused(null);
    try {
      await onSave({ date, name: trimmed, confirmed });
    } catch (caught) {
      setRefused(reasonOf(caught));
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={holiday ? holiday.name : "Add a public holiday"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={!dateValid || trimmed.length < 2}
            loading={busy}
            onClick={() => void save()}
          >
            {holiday ? "Save" : "Add holiday"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Holiday">
          <Input
            value={name}
            autoFocus={!holiday}
            placeholder="Eid al-Fitr"
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field
          label="Date"
          error={
            date !== "" && !dateValid
              ? "Use a full date: day, month and year."
              : undefined
          }
        >
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <Checkbox
          label="The government has confirmed this date"
          {...(confirmed
            ? {}
            : {
                description:
                  "Pay already counts it as a holiday. Attendance treats it as a working day until it is confirmed.",
              })}
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        <Refusal>{refused}</Refusal>
      </div>
    </Modal>
  );
}
