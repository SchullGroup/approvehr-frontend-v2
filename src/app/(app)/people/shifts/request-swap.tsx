"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  Button,
  Field,
  Input,
  Modal,
  Skeleton,
  Textarea,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { spokenDay, timesLabel, type ApiRotaCell } from "@/lib/api/shifts";
import { useRota, useShiftMutations } from "@/lib/store/shifts";

/**
 * "I cannot do Thursday."
 *
 * The one flow on this screen an ordinary member of staff uses, so it is one
 * decision long: pick the colleague. Everything else is derived.
 *
 * ## Why there is no "swap or give away?" choice
 *
 * There cannot be one. Whether this is an exchange or a hand-over is decided by
 * what the colleague is already doing that day, not by a preference:
 *
 * - **They are off that day** → they take the shift. There is nothing to give
 *   back.
 * - **They are working that day** → the two shifts change hands. Handing them a
 *   second shift on a day they already work is a sixteen-hour day, which the API
 *   refuses by name, so it was never an option to offer.
 *
 * So each colleague in the list says which one it will be, and the button says
 * what pressing it does. Asking the user to choose between one real option and
 * one impossible one is the sort of question that looks like flexibility and is
 * actually a trap.
 *
 * ## What happens next
 *
 * The colleague has to agree — a manager cannot agree for them, deliberately —
 * and then somebody who can edit records approves it, which moves both sides of
 * the rota in one go. Until then nothing about the rota has changed.
 */
export function RequestSwapModal({
  open,
  onClose,
  shift,
  employeeId,
  employeeName,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  /** The day being given up. */
  shift: ApiRotaCell;
  /** Whose shift it is. Somebody else's needs permission to edit records. */
  employeeId: string;
  employeeName: string;
  onDone?: () => void;
}) {
  const toast = useToast();
  const { requestSwap } = useShiftMutations();

  /* Everybody, and what they are on that day. One request, and it is what makes
     the list able to say "off that day" rather than making the user guess. */
  const { rota, loading } = useRota({
    from: shift.date,
    to: shift.date,
    includeUnrostered: true,
  });

  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const colleagues = useMemo(() => {
    const rows = rota?.rows ?? [];
    return (
      rows
        .filter((row) => row.employeeId !== employeeId)
        .map((row) => ({
          employeeId: row.employeeId,
          name: row.name,
          employeeNo: row.employeeNo,
          theirs: row.days[0] ?? null,
        }))
        /* Somebody already on the same shift that day is dropped: exchanging a
         night for the same night changes nothing, so offering it is offering a
         no-op. Somebody on a *different* shift stays — that is a real swap. */
        .filter((row) => row.theirs?.shiftId !== shift.shiftId)
        .filter((row) =>
          query.trim() === ""
            ? true
            : row.name.toLowerCase().includes(query.trim().toLowerCase()),
        )
    );
  }, [rota, employeeId, query, shift.shiftId]);

  const chosen = colleagues.find((row) => row.employeeId === picked) ?? null;

  const submit = async () => {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    try {
      await requestSwap({
        assignmentId: shift.assignmentId,
        counterpartyId: chosen.employeeId,
        ...(chosen.theirs
          ? { counterpartyAssignmentId: chosen.theirs.assignmentId }
          : {}),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      toast.push({
        title: `${chosen.name} has been asked`,
        tone: "success",
      });
      setPicked(null);
      setReason("");
      setQuery("");
      onDone?.();
      onClose();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "That did not go through. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Ask somebody to cover"
      description={`${employeeName}, ${shift.shiftName}, ${spokenDay(shift.date)}, ${timesLabel(shift)}`}
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            onClick={() => void submit()}
            loading={busy}
            disabled={!chosen}
          >
            {chosen
              ? chosen.theirs
                ? `Swap with ${chosen.name.split(" ")[0]}`
                : `Ask ${chosen.name.split(" ")[0]}`
              : "Ask"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
            />
            <Input
              type="search"
              aria-label="Find a colleague by name"
              placeholder="Find a colleague"
              className="pl-9"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <fieldset className="mt-3 max-h-72 divide-y divide-line overflow-y-auto border-y border-line">
            <legend className="sr-only">
              Who should take {shift.shiftName} on {spokenDay(shift.date)}
            </legend>
            {loading &&
              [0, 1, 2, 3].map((line) => (
                <div key={line} className="py-3">
                  <Skeleton className="h-6 w-full" />
                </div>
              ))}
            {!loading && colleagues.length === 0 && (
              <p className="py-4 text-body-sm text-muted">
                Nobody else to ask{query.trim() ? " by that name" : ""}.
              </p>
            )}
            {colleagues.map((row) => (
              <label
                key={row.employeeId}
                className="flex min-h-11 cursor-pointer items-center gap-3 py-2 hover:bg-canvas"
              >
                <input
                  type="radio"
                  name="counterparty"
                  value={row.employeeId}
                  checked={picked === row.employeeId}
                  onChange={() => setPicked(row.employeeId)}
                  className="size-4 shrink-0 accent-(--color-accent)"
                />
                <span className="min-w-0 flex-1 truncate text-body-sm font-medium text-ink">
                  {row.name}
                </span>
                <span className="shrink-0 text-body-sm text-muted">
                  {row.theirs
                    ? `You take their ${row.theirs.shiftName}`
                    : "Off that day"}
                </span>
              </label>
            ))}
          </fieldset>
        </div>

        <Field label="Reason" help="They will see this.">
          <Textarea
            rows={2}
            maxLength={300}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Family function that evening."
          />
        </Field>
        {error && (
          <p role="alert" className="text-body-sm text-ink">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
