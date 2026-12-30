"use client";

import { useState } from "react";
import {
  Button,
  Field,
  FieldRow,
  Input,
  Modal,
  Select,
  Skeleton,
} from "@/components/ui";
import {
  addDays,
  shortDay,
  type ApiPattern,
  type ApiRotaCell,
  type ApiShift,
} from "@/lib/api/shifts";
import { useRota, useSwaps } from "@/lib/store/shifts";
import { daysToMove, lastPaidDay, paidLine, useRotaEdits } from "./rota-edits";

/** As far ahead as one read of the rota goes. */
const AHEAD = 91;

/**
 * Moving one person from days to nights.
 *
 * One question, "to what", with the dates already answered: from today, to the
 * last day they are on the rota. The days themselves do not move, only the shift
 * on them, so the week somebody planned around still has the same days in it. A
 * cycle decides its own days, and then theirs are replaced by it.
 */
export function ChangeShift({
  open,
  person,
  shifts,
  patterns,
  defaultFrom,
  onClose,
  onDone,
}: {
  open: boolean;
  person: { id: string; name: string };
  shifts: ApiShift[];
  patterns: ApiPattern[];
  /** Today, or the first day of a later week the grid is showing. */
  defaultFrom: string;
  onClose: () => void;
  onDone: (from: string) => void;
}) {
  const { moveTo, moveToCycle } = useRotaEdits();
  const [from, setFrom] = useState(defaultFrom);
  const [until, setUntil] = useState("");
  const [to, setTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const ahead = useRota({
    from: from || defaultFrom,
    to: addDays(from || defaultFrom, AHEAD),
    includeUnrostered: false,
  });
  const theirs = (
    ahead.rota?.rows.find((row) => row.employeeId === person.id)?.days ?? []
  ).filter((cell): cell is ApiRotaCell => cell !== null);
  const paidTo = lastPaidDay(ahead.rota);
  const last = theirs.at(-1)?.date ?? "";
  const end = until || last;
  const inRange = theirs.filter((cell) => cell.date <= end);

  /* What most of these days are now, so the first choice offered is not the one
     they are already on. */
  const counts = new Map<string, number>();
  for (const cell of inRange) {
    counts.set(cell.shiftId, (counts.get(cell.shiftId) ?? 0) + 1);
  }
  const now = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const usable = shifts.filter((shift) => shift.active && !shift.archived);
  const cycles = patterns.filter(
    (pattern) =>
      pattern.active && !pattern.archived && pattern.shiftDaysPerCycle > 0,
  );
  const choice =
    to ??
    `shift:${(usable.find((shift) => shift.id !== now) ?? usable[0])?.id ?? ""}`;
  const [kind, id = ""] = choice.split(":");
  const shift =
    kind === "shift" ? usable.find((row) => row.id === id) : undefined;
  const cycle =
    kind === "cycle" ? cycles.find((row) => row.id === id) : undefined;

  const moving = cycle ? inRange : daysToMove(inRange, id);
  const target = shift?.name ?? cycle?.name ?? "";

  /* Taking a day off to put it on another shift withdraws any open request for
     somebody to cover it, so that is said when there is one. */
  const asked = useSwaps({ status: "PENDING" });
  const agreed = useSwaps({ status: "ACCEPTED" });
  const movingIds = new Set(moving.map((cell) => cell.assignmentId));
  const requests = [...asked.swaps, ...agreed.swaps].filter(
    (swap) =>
      movingIds.has(swap.requesterShift?.assignmentId ?? "") ||
      movingIds.has(swap.counterpartyShift?.assignmentId ?? ""),
  ).length;

  const save = async () => {
    setBusy(true);
    setRefused(null);
    try {
      if (cycle) await moveToCycle(person.id, inRange, cycle.id, from, end);
      else await moveTo(person.id, moving, id);
      onDone(from);
      onClose();
    } catch (caught) {
      setRefused(
        caught instanceof Error
          ? caught.message
          : "That did not go through. Try again.",
      );
      ahead.reload();
      onDone(from);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Change ${person.name}'s shift`}
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            onClick={() => void save()}
            loading={busy}
            disabled={
              ahead.loading ||
              moving.length === 0 ||
              end < from ||
              paidTo !== null
            }
          >
            {target ? `Move to ${target}` : "Move"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Move to">
          <Select
            value={choice}
            onChange={(event) => setTo(event.target.value)}
          >
            {usable.map((row) => (
              <option key={row.id} value={`shift:${row.id}`}>
                {`${row.name}, ${row.startTime} to ${row.endTime}`}
              </option>
            ))}
            {cycles.length > 0 && (
              <optgroup label="A cycle">
                {cycles.map((row) => (
                  <option key={row.id} value={`cycle:${row.id}`}>
                    {row.name}
                  </option>
                ))}
              </optgroup>
            )}
          </Select>
        </Field>
        <FieldRow phone="pair">
          <Field
            label="From"
            required
            {...(paidTo ? { error: paidLine(paidTo) } : {})}
          >
            <Input
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </Field>
          <Field label="Until" required>
            <Input
              type="date"
              value={end}
              min={from}
              onChange={(event) => setUntil(event.target.value)}
            />
          </Field>
        </FieldRow>

        {ahead.loading ? (
          <Skeleton className="h-5 w-56" />
        ) : (
          <p aria-live="polite" className="text-body-sm text-muted">
            {theirs.length === 0
              ? `${person.name} is not on the rota from ${shortDay(from)}.`
              : moving.length === 0
                ? `They are already on ${target}.`
                : cycle
                  ? `${String(moving.length)} ${moving.length === 1 ? "day comes" : "days come"} off and the cycle decides from ${shortDay(from)} to ${shortDay(end)}.`
                  : `${String(moving.length)} ${moving.length === 1 ? "day moves" : "days move"} to ${target}, ${shortDay(moving[0]?.date ?? from)} to ${shortDay(moving.at(-1)?.date ?? end)}.`}
            {requests > 0 &&
              moving.length > 0 &&
              ` ${String(requests)} open cover ${requests === 1 ? "request" : "requests"} on those days will be withdrawn.`}
          </p>
        )}
        {refused && (
          <p role="alert" className="text-body-sm text-ink">
            {refused}
          </p>
        )}
      </div>
    </Modal>
  );
}
