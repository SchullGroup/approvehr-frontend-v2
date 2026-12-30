"use client";

import { useState } from "react";
import { Button, Modal } from "@/components/ui";
import { PeopleTicks, type TickPerson } from "./people-ticks";

export type PaidPerson = TickPerson & {
  /** On the payroll now. */
  on: boolean;
};

/**
 * Who is paid on an extra payroll, once it exists.
 *
 * Whoever is on it is ticked and everybody else is not, so one list both takes people off and puts
 * people on. Each change is the same single call the rest of the run uses, so the run records who
 * decided. If one does not go through the list stays open and says who, and pressing the button
 * again tries exactly those.
 */
export function ChoosePaidDialog({
  onClose,
  people,
  leaveOff,
  putBack,
  onDone,
}: {
  onClose: () => void;
  people: readonly PaidPerson[];
  leaveOff: (employeeId: string) => Promise<unknown>;
  putBack: (employeeId: string) => Promise<unknown>;
  /** Something changed, so the payroll has to be read again. */
  onDone: () => void;
}) {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(
    () => new Set(people.filter((row) => row.on).map((row) => row.employeeId)),
  );
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  const [progress, setProgress] = useState<{ done: number; of: number } | null>(
    null,
  );
  const [failed, setFailed] = useState<string[]>([]);
  const busy = progress !== null;
  /* Already moved once in this sitting counts as the other way round now. */
  const isOn = (row: PaidPerson) => row.on !== saved.has(row.employeeId);
  const moved = people.filter(
    (row) => ticked.has(row.employeeId) !== isOn(row),
  );

  async function confirm() {
    if (moved.length === 0) {
      onClose();
      return;
    }
    setFailed([]);
    const missed: PaidPerson[] = [];
    const done = new Set(saved);
    for (const [index, person] of moved.entries()) {
      setProgress({ done: index, of: moved.length });
      try {
        await (ticked.has(person.employeeId) ? putBack : leaveOff)(
          person.employeeId,
        );
        if (done.has(person.employeeId)) done.delete(person.employeeId);
        else done.add(person.employeeId);
      } catch {
        missed.push(person);
      }
    }
    setProgress(null);
    setSaved(done);
    if (missed.length < moved.length) onDone();
    if (missed.length === 0) onClose();
    else setFailed(missed.map((person) => person.name));
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Who is paid on this payroll?"
      size="md"
      dismissible={!busy}
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          {progress && (
            <p
              role="status"
              className="mr-auto text-body-sm tabular-nums text-muted"
            >
              {progress.done + 1} of {progress.of}
            </p>
          )}
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            onClick={() => void confirm()}
            disabled={ticked.size === 0}
            loading={busy}
          >
            Save
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <PeopleTicks
          people={people}
          ticked={ticked}
          onChange={setTicked}
          disabled={busy}
        />
        {failed.length > 0 && (
          <p role="alert" className="text-body-sm text-warning-text">
            Not saved for {failed.join(", ")}. Press Save to try again.
          </p>
        )}
      </div>
    </Modal>
  );
}
