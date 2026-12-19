"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Button, Checkbox, Input, Modal } from "@/components/ui";

export type PaidPerson = {
  employeeId: string;
  name: string;
  employeeNo: string;
};

/**
 * Who is paid on an extra payroll.
 *
 * An extra payroll is prepared for everybody, because that is what a prepare
 * is. The usual reason to make one is the opposite: one person is owed
 * something the month's payroll could no longer take, and the other forty-odd
 * are already paid. Leaving each of them off by hand meant forty dialogs, so
 * this is one list.
 *
 * Everybody starts ticked, because that is what the run is right now. "Untick
 * everyone" is the quick way in for the common case, then tick whoever is
 * being paid. Nothing is written until the button is pressed, and it only ever
 * leaves people off this one payroll: they are back on the next period's
 * automatically, the same as any other exclusion.
 *
 * The leaving-off is done here, one person at a time, through the same call
 * the single exclusion uses, so the run records who decided and nothing about
 * it is new to the API. If somebody does not go through the list stays open
 * with them still unticked and says who, so pressing the button again is
 * exactly the retry.
 */
export function ChoosePaidDialog({
  open,
  onClose,
  people,
  leaveOff,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  people: readonly PaidPerson[];
  /** Leaves one person off the run. Rejects when the API refuses. */
  leaveOff: (employeeId: string) => Promise<unknown>;
  /**
   * Called once the loop has finished. The caller closes the dialog when
   * nobody failed; when somebody did it stays open and says who.
   */
  onDone: (result: { leftOff: number; failed: number }) => void;
}) {
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState("");
  const [progress, setProgress] = useState<{ done: number; of: number } | null>(
    null,
  );
  const [failed, setFailed] = useState<string[]>([]);

  const busy = progress !== null;
  const paid = people.length - unticked.size;
  const needle = query.trim().toLowerCase();
  const shown = useMemo(
    () =>
      needle
        ? people.filter(
            (person) =>
              person.name.toLowerCase().includes(needle) ||
              person.employeeNo.toLowerCase().includes(needle),
          )
        : people,
    [people, needle],
  );

  function toggle(employeeId: string) {
    setUnticked((prior) => {
      const next = new Set(prior);
      if (next.has(employeeId)) next.delete(employeeId);
      else next.add(employeeId);
      return next;
    });
  }

  function close() {
    if (busy) return;
    setUnticked(new Set());
    setQuery("");
    setFailed([]);
    onClose();
  }

  async function confirm() {
    const todo = people.filter((person) => unticked.has(person.employeeId));
    if (todo.length === 0) return;
    setFailed([]);
    const missed: PaidPerson[] = [];
    for (const [index, person] of todo.entries()) {
      setProgress({ done: index, of: todo.length });
      try {
        await leaveOff(person.employeeId);
      } catch {
        missed.push(person);
      }
    }
    setProgress(null);
    const leftOff = todo.length - missed.length;
    if (missed.length > 0) {
      setFailed(missed.map((person) => person.name));
      /* Only the ones that did not go through stay unticked, so the button
         tries exactly them again. */
      setUnticked(new Set(missed.map((person) => person.employeeId)));
      onDone({ leftOff, failed: missed.length });
      return;
    }
    setUnticked(new Set());
    setQuery("");
    onDone({ leftOff, failed: 0 });
  }

  const allTicked = unticked.size === 0;
  const noneTicked = paid === 0;

  return (
    <Modal
      open={open}
      onClose={close}
      title="Who is paid on this payroll?"
      description="People you untick are left off this payroll only."
      size="md"
      dismissible={!busy}
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          {progress && (
            <p
              role="status"
              className="mr-auto text-body-sm tabular-nums text-muted"
            >
              Leaving off {progress.done + 1} of {progress.of}
            </p>
          )}
          <Button variant="secondary" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            onClick={() => void confirm()}
            disabled={noneTicked || allTicked}
            loading={busy}
          >
            {noneTicked
              ? "Tick at least one"
              : `Pay ${paid} ${paid === 1 ? "person" : "people"}`}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-faint"
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name or staff number"
            aria-label="Search people"
            className="pl-9"
            disabled={busy}
          />
        </div>

        <div className="flex items-center justify-between gap-3 text-body-sm text-muted">
          <span className="tabular-nums">
            {paid} of {people.length} ticked
          </span>
          <button
            type="button"
            className="font-medium text-ink underline underline-offset-2 disabled:opacity-50"
            disabled={busy}
            onClick={() =>
              setUnticked(
                allTicked
                  ? new Set(people.map((person) => person.employeeId))
                  : new Set(),
              )
            }
          >
            {allTicked ? "Untick everyone" : "Tick everyone"}
          </button>
        </div>

        <ul className="max-h-[50vh] overflow-y-auto rounded-md border border-line">
          {shown.map((person) => (
            <li
              key={person.employeeId}
              className="border-b border-line px-3 py-2 last:border-b-0"
            >
              <Checkbox
                checked={!unticked.has(person.employeeId)}
                onChange={() => toggle(person.employeeId)}
                disabled={busy}
                label={
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="truncate text-ink">{person.name}</span>
                    <span className="shrink-0 text-meta tabular-nums text-faint">
                      {person.employeeNo}
                    </span>
                  </span>
                }
              />
            </li>
          ))}
          {shown.length === 0 && (
            <li className="px-3 py-6 text-center text-body-sm text-muted">
              Nobody matches.
            </li>
          )}
        </ul>

        {failed.length > 0 && (
          <p role="alert" className="text-body-sm text-ink">
            These did not go through: {failed.join(", ")}. Press the button to
            try them again.
          </p>
        )}
      </div>
    </Modal>
  );
}
