"use client";

import { useState } from "react";
import { Avatar, Button, Modal } from "@/components/ui";
import type { RunException } from "@/lib/api/payroll";
import { useOpenSession } from "@/lib/use-open-session";

/**
 * What the payroll noticed about a person that somebody should see before approving it.
 *
 * None of it stops the run. Each was a sentence behind a small mark in one person's panel, so a
 * man who left in November was still being paid in February and nothing on the page said so.
 */
const WORTH_CHECKING: Record<string, "gone" | "pay"> = {
  exit_last_day_passed: "gone",
  exit_final_pay: "pay",
  exit_loan_outstanding: "pay",
  exit_lender_loan_outstanding: "pay",
  exit_equipment_outstanding: "pay",
  exit_leave_untaken: "pay",
  paid_nothing: "pay",
  pay_ran_out: "pay",
  pay_changes_mid_period: "pay",
};

export type PersonToCheck = {
  employeeId: string;
  name: string;
  department: string;
  notes: string[];
  /** Their last day has passed, so leaving them off is the likely answer. */
  gone: boolean;
  /** Changes when what is said about them does, so an old "Looks right" does not cover it. */
  key: string;
};

export function peopleToCheck(
  exceptions: readonly RunException[],
  who: (id: string) => { name: string; department: string } | null,
  looked: ReadonlySet<string>,
): PersonToCheck[] {
  const people = new Map<string, PersonToCheck>();
  for (const { code, employeeId, message } of exceptions) {
    const kind = WORTH_CHECKING[code];
    if (!kind || !employeeId) continue;
    const known = people.get(employeeId);
    if (known) {
      known.notes.push(message);
      known.gone ||= kind === "gone";
      known.key += message;
      continue;
    }
    const person = who(employeeId);
    if (!person) continue;
    people.set(employeeId, {
      employeeId,
      ...person,
      notes: [message],
      gone: kind === "gone",
      key: employeeId + message,
    });
  }
  return [...people.values()].filter((person) => !looked.has(person.key));
}

type Props = {
  open: boolean;
  onClose: () => void;
  people: readonly PersonToCheck[];
  /** May change the payroll. An approver who may not can still read each one. */
  canEdit: boolean;
  onLooked: (key: string) => void;
  onChangePay: (employeeId: string) => void;
  onLeaveOff: (employeeId: string) => Promise<void>;
  /** Somebody was left off: works the payroll out again, once, at the end. */
  onChanged: () => void;
};

/** One person at a time: what was noticed, and what to do about it. */
export function CheckPeopleDialog(props: Props) {
  const session = useOpenSession(props.open);
  return <CheckPeople key={session} {...props} />;
}

function CheckPeople({
  open,
  onClose,
  people: given,
  canEdit,
  onLooked,
  onChangePay,
  onLeaveOff,
  onChanged,
}: Props) {
  /* Who there was when it opened: each answer takes them off the list outside. */
  const [people] = useState(given);
  const [at, setAt] = useState(0);
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const person = people[at];

  function finish(didChange: boolean) {
    if (didChange) onChanged();
    onClose();
  }
  function next(didChange: boolean) {
    if (at + 1 >= people.length) finish(didChange);
    else setAt(at + 1);
  }

  async function leaveOff() {
    if (!person) return;
    setBusy(true);
    setError(null);
    try {
      await onLeaveOff(person.employeeId);
      setChanged(true);
      setBusy(false);
      next(true);
    } catch (caught) {
      setBusy(false);
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : "That did not save. Try again.",
      );
    }
  }

  if (!person) return null;

  const looksRight = () => {
    onLooked(person.key);
    next(changed);
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) finish(changed);
      }}
      title={
        people.length === 1
          ? "Check 1 person"
          : `Check ${String(at + 1)} of ${String(people.length)}`
      }
      size="md"
      footer={
        !canEdit ? (
          <Button variant="accent" onClick={looksRight}>
            Looks right
          </Button>
        ) : person.gone ? (
          <>
            <Button variant="ghost" disabled={busy} onClick={looksRight}>
              Keep them on
            </Button>
            <Button
              variant="accent"
              loading={busy}
              onClick={() => void leaveOff()}
            >
              Leave off this payroll
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="ghost"
              onClick={() => {
                finish(changed);
                onChangePay(person.employeeId);
              }}
            >
              Change their pay
            </Button>
            <Button variant="accent" onClick={looksRight}>
              Looks right
            </Button>
          </>
        )
      }
    >
      <div
        key={person.employeeId}
        className="motion-swap-in flex flex-col gap-4"
      >
        <div className="flex items-center gap-3">
          <Avatar
            name={person.name}
            employeeId={person.employeeId}
            tone="accent"
          />
          <div className="min-w-0">
            <p className="truncate text-body-md font-semibold text-ink">
              {person.name}
            </p>
            {person.department && person.department !== "—" && (
              <p className="text-body-sm text-muted">{person.department}</p>
            )}
          </div>
        </div>
        {person.notes.map((note) => (
          <p key={note} className="text-body-sm leading-relaxed text-body">
            {note}
          </p>
        ))}
        {error && (
          <p role="alert" className="text-body-sm text-warning-text">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
