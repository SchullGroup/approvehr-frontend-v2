"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { Button, LedgerSection, Skeleton, TextLink } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  shortDay,
  spokenDay,
  timesLabel,
  type ApiRotaCell,
  type ApiSwap,
} from "@/lib/api/shifts";
import { useSession } from "@/lib/store/session";
import { swapAsk, useMyRota, useShiftMutations } from "@/lib/store/shifts";
import { RowMenu } from "../attendance/page-menu";
import { useOpened } from "../attendance/use-opened";
import { colourFor, shiftColours } from "./palette";
import { RequestSwapModal } from "./request-swap";
import { DeclineSwapModal } from "./swaps";

/** A profile is a summary: thirteen night rows say no more than a few and a link. */
const SHOWN = 6;

/**
 * Your own shifts, for `/profile` and for Attendance, where a change to them is told
 * (the notification opens it).
 *
 * Exported from the shifts directory rather than written again inside the
 * profile screen, so there is one component that knows what a rota looks like to
 * the person working it.
 *
 * 1. **Anything waiting on you.** A colleague asking you to take Thursday night
 *    is the only thing here that is a task.
 * 2. **Your next shift**, in full: the answer to why somebody opened this.
 * 3. **The few after it**, as a list. A grid of one person is a list with extra
 *    columns.
 *
 * Nothing at all when this sign-in has no staff record.
 */
export function MyRota({
  className,
  onlyWithShifts = false,
}: {
  className?: string;
  /** Nothing at all for somebody with no shift and nothing to answer. */
  onlyWithShifts?: boolean;
}) {
  const { employeeId, displayName } = useSession();
  const { myRota, loading, noRecord, reload } = useMyRota();
  const { acceptSwap, declineSwap } = useShiftMutations();

  const asking = useOpened<ApiRotaCell>();
  const declining = useOpened<ApiSwap>();
  const [busy, setBusy] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ id: string; why: string } | null>(
    null,
  );

  const colours = useMemo(
    () =>
      shiftColours([
        ...new Map(
          (myRota?.days ?? []).map((day) => [
            day.shiftId,
            { ...day, id: day.shiftId },
          ]),
        ).values(),
      ]),
    [myRota],
  );

  if (noRecord) return null;
  if (
    onlyWithShifts &&
    !myRota?.next &&
    !myRota?.days.length &&
    !myRota?.awaitingMe.length
  ) {
    return null;
  }

  const run = async (id: string, action: () => Promise<unknown>) => {
    setBusy(id);
    setRefused(null);
    try {
      await action();
      reload();
    } catch (caught) {
      setRefused({
        id,
        why:
          caught instanceof ApiError
            ? caught.message
            : "Something went wrong. Try again.",
      });
    } finally {
      setBusy(null);
    }
  };

  const next = myRota?.next ?? null;
  const rest = (myRota?.days ?? []).filter(
    (day) =>
      day.assignmentId !== next?.assignmentId &&
      (next === null || day.date > next.date),
  );

  return (
    <div className={className}>
      <LedgerSection
        title="Your shifts"
        action={
          <TextLink href="/people/shifts" className="text-body-sm">
            See the whole rota
          </TextLink>
        }
      >
        {loading && !myRota ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <>
            {(myRota?.awaitingMe ?? []).map((swap) => (
              <div
                key={swap.id}
                className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line py-3"
              >
                <div className="min-w-0 flex-1 basis-56">
                  <p className="text-body-sm font-medium text-ink">
                    {swap.requester?.name ?? "A colleague"} asked you to cover
                  </p>
                  <p className="mt-0.5 text-body-sm text-body">
                    {swapAsk(swap)}
                  </p>
                  {swap.reason && (
                    <p className="mt-0.5 text-meta text-muted">{`“${swap.reason}”`}</p>
                  )}
                  {refused?.id === swap.id && (
                    <p role="alert" className="mt-1 text-body-sm text-ink">
                      {refused.why}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy === swap.id}
                    onClick={() => declining.show(swap)}
                  >
                    Turn down
                  </Button>
                  <Button
                    variant="approve"
                    size="sm"
                    loading={busy === swap.id}
                    onClick={() => void run(swap.id, () => acceptSwap(swap.id))}
                  >
                    Agree
                  </Button>
                </div>
              </div>
            ))}

            {!next && rest.length === 0 ? (
              <p className="border-t border-line py-4 text-body-sm text-muted">
                You have no shifts coming up.
              </p>
            ) : (
              <ul className="divide-y divide-line border-y border-line">
                {[...(next ? [next] : []), ...rest.slice(0, SHOWN)].map(
                  (day) => (
                    <li
                      key={day.assignmentId}
                      className="flex items-center gap-3 py-1.5"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-3 shrink-0 rounded-sm",
                          colourFor(colours, day.shiftId).swatch,
                        )}
                      />
                      <span className="min-w-0 flex-1 text-body-sm text-body sm:flex sm:gap-6">
                        <span className="block font-medium text-ink sm:w-64">
                          {day === next
                            ? `Next: ${spokenDay(day.date)}`
                            : spokenDay(day.date)}
                        </span>
                        <span className="tabular block text-muted">
                          {`${day.shiftName}, ${timesLabel(day)}`}
                        </span>
                      </span>
                      <RowMenu
                        label={`Actions for ${shortDay(day.date)}`}
                        items={[
                          {
                            label: "Ask somebody to cover",
                            onSelect: () => asking.show(day),
                          },
                        ]}
                      />
                    </li>
                  ),
                )}
              </ul>
            )}
            {rest.length > SHOWN && myRota && (
              <p className="mt-2 text-body-sm text-muted">
                {`${String(rest.length - SHOWN)} more to ${shortDay(myRota.to)}`}
              </p>
            )}
          </>
        )}
      </LedgerSection>

      {asking.value && employeeId && (
        <RequestSwapModal
          key={`ask-${String(asking.key)}`}
          open={asking.open}
          onClose={asking.hide}
          shift={asking.value}
          employeeId={employeeId}
          employeeName={displayName ?? "You"}
          onDone={reload}
        />
      )}

      {declining.value && (
        <DeclineSwapModal
          key={`decline-${String(declining.key)}`}
          open={declining.open}
          swap={declining.value}
          onClose={declining.hide}
          onDecline={(reason) => {
            const target = declining.value;
            declining.hide();
            if (target) {
              void run(target.id, () => declineSwap(target.id, reason));
            }
          }}
        />
      )}
    </div>
  );
}
