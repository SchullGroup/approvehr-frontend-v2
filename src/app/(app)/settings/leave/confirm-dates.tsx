"use client";

import { useState } from "react";
import { Button, Modal } from "@/components/ui";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import type { PublicHolidayRow } from "@/lib/api/leave";
import { spokenDay } from "@/lib/api/shifts";

/**
 * The dates nobody has confirmed, one at a time: confirm it, or leave it.
 *
 * The list is taken when this opens. The page's own list shortens as each one
 * is confirmed, and reading it live would skip every other date.
 */
export function ConfirmDates({
  dates,
  open,
  onConfirm,
  onClose,
}: {
  dates: readonly PublicHolidayRow[];
  open: boolean;
  onConfirm: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const [list] = useState(dates);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const holiday = list[at];

  const next = () => {
    setRefused(null);
    if (at + 1 < list.length) setAt(at + 1);
    else onClose();
  };

  const confirm = async () => {
    if (!holiday) return;
    setBusy(true);
    setRefused(null);
    try {
      await onConfirm(holiday.id);
      next();
    } catch (caught) {
      setRefused(reasonOf(caught));
    } finally {
      setBusy(false);
    }
  };

  if (!holiday) return null;
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={holiday.name}
      footer={
        <>
          <Button variant="ghost" onClick={next}>
            Not yet
          </Button>
          <Button
            variant="accent"
            loading={busy}
            onClick={() => void confirm()}
          >
            Yes, it is confirmed
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-body-sm">
        {list.length > 1 && (
          <p className="tabular text-muted">
            {at + 1} of {list.length}
          </p>
        )}
        <p className="text-body-lg font-medium text-ink">
          {spokenDay(holiday.date)}
        </p>
        <p className="text-body">
          Has the government confirmed this date? Pay already counts it as a
          holiday. Attendance and the help desk count it once it is confirmed.
        </p>
        <Refusal>{refused}</Refusal>
      </div>
    </Modal>
  );
}
