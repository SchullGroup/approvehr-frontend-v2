"use client";

import { useState } from "react";
import {
  Button,
  Checkbox,
  ConfirmDialog,
  Field,
  Input,
  Modal,
  type RowActionItem,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { UNCONFIRMED_HOLIDAY_EFFECT } from "@/lib/api/leave";
import { useCan } from "@/lib/permissions";
import { useHolidayMutations, usePublicHolidays } from "@/lib/store/holidays";
import { dayTitle } from "../day-people";
import { useOpened } from "../use-opened";

/**
 * Making a date a public holiday, from the calendar you are looking at.
 *
 * ## Why it belongs here and not only in Settings
 *
 * `/settings/leave` has the full holidays panel, and it is the right home for
 * loading a year at a time. It is the wrong place to be the **only** door: a
 * Nigerian public holiday is frequently proclaimed days before it happens, and
 * the moment somebody finds out is the moment they are looking at the month —
 * on this calendar, at the date. Making them leave, find a settings page and
 * type the date they were already pointing at is how a date gets recorded late
 * or not at all.
 *
 * ## What it does not do
 *
 * It does not change the attendance for that date, which is a separate fact and
 * stays exactly as it was. The screen asks again afterwards, so what kind of day
 * it now is comes back from the server rather than being guessed at here.
 *
 * ## Confirmed, and the asymmetry that surprises people
 *
 * A date can be added before it is gazetted, which is the common case and the
 * reason `confirmed` exists at all. `UNCONFIRMED_HOLIDAY_EFFECT` is the API's
 * own sentence about what that costs — payroll proration and overtime read
 * **every** holiday row and ignore `confirmed`, while the timesheet and the
 * help desk's SLA clock filter to confirmed ones. So an expected date already
 * costs money before it is announced and still shows as a working day here.
 * That is stated rather than smoothed over, because somebody adding a date
 * needs to know which half of the product will act on it tonight.
 */
export function useDayHoliday({
  date,
  onChanged,
}: {
  /** `YYYY-MM-DD`, the selected date. */
  date: string;
  onChanged: () => void;
}): {
  /** What the date is called, confirmed or not. Null for an ordinary day. */
  name: string | null;
  items: RowActionItem[];
  dialogs: React.ReactNode;
  /** Why the last change was turned down. */
  refused: string | null;
} {
  const canManage = useCan("MANAGE_SETTINGS");
  const calendar = usePublicHolidays(Number(date.slice(0, 4)));
  const mutations = useHolidayMutations();

  const adding = useOpened<true>();
  const removing = useOpened<string>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const row = calendar.holidays.find((entry) => entry.date === date) ?? null;

  /* The server decides what the day now is, so both changes ask for it again
     rather than patching it here. */
  const change = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setRefused(null);
    try {
      await action();
      calendar.reload();
      onChanged();
    } catch (caught) {
      setRefused(
        caught instanceof ApiError ? caught.message : "Try again in a moment.",
      );
    } finally {
      removing.hide();
      setBusy(false);
    }
  };

  /* Absent, not disabled, for somebody who cannot change the company's
     calendar. While it is still loading there is nothing to say either: the
     date may already be a holiday. */
  const items: RowActionItem[] =
    !canManage || calendar.loading
      ? []
      : row
        ? [
            {
              label: "Mark as gazetted",
              available: !row.confirmed,
              disabled: busy,
              onSelect: () =>
                void change(() =>
                  mutations.update(row.id, { confirmed: true }),
                ),
            },
            {
              label: "Remove the holiday",
              tone: "danger",
              onSelect: () => removing.show(row.name),
            },
          ]
        : [
            {
              label: "Make it a public holiday",
              onSelect: () => adding.show(true),
            },
          ];

  return {
    name: row?.name ?? null,
    items,
    refused,
    dialogs: (
      <>
        {adding.value && (
          <AddHolidayDialog
            key={adding.key}
            open={adding.open}
            date={date}
            onClose={adding.hide}
            onAdded={() => {
              adding.hide();
              calendar.reload();
              onChanged();
            }}
          />
        )}
        {/* Named from what was opened: the day has lost its holiday by the time
            this is on its way out. */}
        {removing.value && (
          <ConfirmDialog
            open={removing.open}
            onClose={removing.hide}
            onConfirm={() => {
              if (row) void change(() => mutations.remove(row.id));
            }}
            title={`Remove ${removing.value}?`}
            confirmLabel="Remove it"
            tone="danger"
            loading={busy}
            /* `HOLIDAY_DELETE_EFFECTS`, in two sentences. */
            body="It becomes an ordinary day for attendance, overtime and any payroll not yet run. Leave already approved keeps its days."
          />
        )}
      </>
    ),
  };
}

function AddHolidayDialog({
  open,
  date,
  onClose,
  onAdded,
}: {
  open: boolean;
  date: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const mutations = useHolidayMutations();
  const [name, setName] = useState("");
  /* Confirmed by default, matching the API's own column default: somebody
     adding a date they have seen proclaimed should not have to say so twice.
     Unticking it is the deliberate act, for a date that is expected. */
  const [confirmed, setConfirmed] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const save = async () => {
    if (name.trim().length < 2) {
      setFailed("Give it a name people will recognise.");
      return;
    }
    setBusy(true);
    setFailed(null);
    try {
      await mutations.create({ date, name: name.trim(), confirmed });
      onAdded();
    } catch (caught) {
      setFailed(
        caught instanceof ApiError
          ? caught.message
          : "That did not save. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a public holiday"
      description={dayTitle(date)}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="accent" loading={busy} onClick={() => void save()}>
            Add holiday
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field
          label="What it is called"
          required
          {...(failed ? { error: failed } : {})}
        >
          <Input
            value={name}
            autoFocus
            placeholder="Eid al-Fitr"
            onChange={(event) => setName(event.target.value)}
          />
        </Field>

        <Checkbox
          label="It has been gazetted"
          description="Leave this unticked for a date you are expecting but which has not been announced yet."
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
        />

        {/* The asymmetry, in the API's own words, and only where it applies.
            Somebody adding an expected date needs to know that half the product
            will act on it tonight and half will not. */}
        {!confirmed && (
          <div className="flex flex-col gap-1.5 text-meta text-muted">
            {/* Two halves, and they are the point: one part of the product acts
                on an ungazetted date tonight and the other does not. Rendered
                as the API names them rather than joined into a sentence, so a
                reader can see which is which. */}
            <span>{UNCONFIRMED_HOLIDAY_EFFECT.acts}</span>
            <span>{UNCONFIRMED_HOLIDAY_EFFECT.waits}</span>
          </div>
        )}
      </div>
    </Modal>
  );
}
