"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Drawer,
  Field,
  LedgerSection,
  LoadState,
  Modal,
  StatusLine,
  Textarea,
  type StatusTone,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  crossesMidnight,
  shortDay,
  timesLabel,
  type ApiSwap,
  type SwapStatus,
} from "@/lib/api/shifts";
import { useCan } from "@/lib/permissions";
import { useSession } from "@/lib/store/session";
import {
  SWAP_STATUS_LABEL,
  swapAsk,
  useShiftMutations,
  useSwaps,
} from "@/lib/store/shifts";
import { RowMenu } from "../attendance/page-menu";
import { useOpened } from "../attendance/use-opened";

const TONE: Record<SwapStatus, StatusTone> = {
  PENDING: "waiting",
  ACCEPTED: "waiting",
  APPROVED: "good",
  DECLINED: "quiet",
  CANCELLED: "quiet",
};

/**
 * Cover requests waiting on somebody.
 *
 * ## The two answers are the point, not friction
 *
 * A swap moves two people's working week, so two people have to say yes: the
 * colleague being asked, and somebody who signs swaps off. The API refuses
 * approval until the colleague has agreed, and **a manager cannot agree for
 * them.** A shift somebody never agreed to work is a rota written for them by
 * somebody else.
 *
 * So a row shows only the buttons the person reading it can press: the colleague
 * sees Agree and Turn down, whoever may approve sees Approve once it is agreed,
 * and withdrawing is in the row's menu.
 *
 * ## Only when there are any
 *
 * It sits above the rota, because it is the one thing on the page that is a task,
 * and it is not there at all when nobody is waiting. The settled ones are in
 * `PastCoverRequests`, from the page's menu.
 *
 * Scoping is the API's: without the rota you are shown only the swaps you asked
 * or were asked.
 */
export function SwapPanel({
  requests,
  onChanged,
}: {
  requests: OpenCover;
  /** Called after anything that moves the rota, so the grid can reload. */
  onChanged: () => void;
}) {
  const { rows, error, reload } = requests;
  if (rows.length === 0 && !error) return null;

  return (
    <LedgerSection title="Cover requests">
      <LoadState
        loading={false}
        error={error}
        subject="the cover requests"
        onRetry={reload}
        hasData={rows.length > 0}
      >
        <SwapList rows={rows} onChanged={onChanged} />
      </LoadState>
    </LedgerSection>
  );
}

type OpenCover = {
  rows: ApiSwap[];
  error: ApiError | null;
  reload: () => void;
};

/**
 * The cover requests still waiting on somebody.
 *
 * "Open" is two statuses, read as two requests rather than one long list
 * filtered here: the list is paged, so a company with two hundred settled swaps
 * would push the three open ones off page one.
 *
 * The last answer stays up while the next is on its way, so answering one does
 * not blink the rest off the page and back.
 */
export function useOpenCover(): OpenCover {
  const pending = useSwaps({ status: "PENDING" });
  const accepted = useSwaps({ status: "ACCEPTED" });
  const loading = pending.loading || accepted.loading;
  const now = useMemo(
    () =>
      [...pending.swaps, ...accepted.swaps].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
    [pending.swaps, accepted.swaps],
  );
  const [kept, setKept] = useState<ApiSwap[]>([]);
  if (!loading && kept !== now) setKept(now);

  return {
    rows: loading ? kept : now,
    error: pending.error ?? accepted.error,
    reload: () => {
      pending.reload();
      accepted.reload();
    },
  };
}

/** Every request there has been, whatever became of it. */
export function PastCoverRequests({
  open,
  onClose,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const all = useSwaps({});
  return (
    <Drawer open={open} onClose={onClose} title="Cover requests" size="lg">
      <LoadState
        loading={all.loading}
        error={all.error}
        subject="the cover requests"
        onRetry={all.reload}
        skeleton="list"
      >
        {all.swaps.length === 0 ? (
          <p className="text-body-sm text-muted">Nobody has asked for cover.</p>
        ) : (
          <SwapList
            rows={all.swaps}
            onChanged={() => {
              all.reload();
              onChanged();
            }}
          />
        )}
      </LoadState>
    </Drawer>
  );
}

/**
 * Once a swap is approved the shift is the colleague's, and the API reads who
 * asked from the shift, so both names come back as theirs.
 */
function whoAsked(swap: ApiSwap): string {
  const { requester, counterparty } = swap;
  if (requester?.employeeId === counterparty.employeeId) {
    return `${counterparty.name} agreed to cover`;
  }
  return `${requester?.name ?? "Somebody"} asked ${counterparty.name} to cover`;
}

function SwapList({
  rows,
  onChanged,
}: {
  rows: readonly ApiSwap[];
  onChanged: () => void;
}) {
  const { employeeId } = useSession();
  /**
   * Two grants, because the API refuses them separately.
   *
   * Approving a swap is `APPROVE_SHIFT_SWAP`, a checker's act, apart from writing
   * the rota for the same reason `APPROVE_PAYROLL` is apart from `RUN_PAYROLL`.
   * Turning one down or withdrawing it on somebody else's behalf overrides their
   * rota, so it is `MANAGE_ROTA`.
   */
  const canApprove = useCan("APPROVE_SHIFT_SWAP");
  const canManageRota = useCan("MANAGE_ROTA");
  const { acceptSwap, approveSwap, declineSwap, cancelSwap } =
    useShiftMutations();
  const declining = useOpened<ApiSwap>();
  const [busy, setBusy] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ id: string; why: string } | null>(
    null,
  );

  const run = async (id: string, action: () => Promise<unknown>) => {
    setBusy(id);
    setRefused(null);
    try {
      await action();
      onChanged();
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

  return (
    <>
      <ul className="divide-y divide-line border-y border-line">
        {rows.map((swap) => {
          const isCounterparty =
            employeeId !== null && swap.counterparty.employeeId === employeeId;
          const isRequester =
            employeeId !== null && swap.requester?.employeeId === employeeId;
          const working = busy === swap.id;
          const isOpen =
            swap.status === "PENDING" || swap.status === "ACCEPTED";
          const mayAnswer = swap.status === "PENDING" && isCounterparty;
          const mayApprove = swap.status === "ACCEPTED" && canApprove;
          /* Turning down a swap the colleague already accepted is an override on
             their rota, not an approval, so it follows the rota grant. */
          const mayTurnDown =
            mayAnswer || (swap.status === "ACCEPTED" && canManageRota);

          return (
            <li
              key={swap.id}
              className="flex flex-wrap items-center gap-x-6 gap-y-3 py-3"
            >
              <div className="min-w-0 flex-1 basis-64">
                <p className="text-body-sm font-medium text-ink">
                  {whoAsked(swap)}
                </p>
                <p className="mt-0.5 text-body-sm text-body">{swapAsk(swap)}</p>
                {swap.requesterShift && (
                  <p className="tabular mt-0.5 text-meta text-muted">
                    {timesLabel({
                      ...swap.requesterShift,
                      /* `ApiSwapSide` carries the times and not the flag. */
                      crossesMidnight: crossesMidnight(
                        swap.requesterShift.startTime,
                        swap.requesterShift.endTime,
                      ),
                    })}
                  </p>
                )}
                {swap.reason && (
                  <p className="mt-0.5 text-meta text-muted">{`“${swap.reason}”`}</p>
                )}
                {swap.declinedReason && (
                  <p className="mt-0.5 text-meta text-body">
                    {swap.declinedReason}
                  </p>
                )}
                {refused?.id === swap.id && (
                  <p role="alert" className="mt-1 text-body-sm text-ink">
                    {refused.why}
                  </p>
                )}
              </div>
              <StatusLine tone={TONE[swap.status]}>
                {mayAnswer ? "Waiting for you" : SWAP_STATUS_LABEL[swap.status]}
              </StatusLine>
              <div className="ml-auto flex shrink-0 items-center gap-2 empty:hidden">
                {mayTurnDown && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => declining.show(swap)}
                    disabled={working}
                  >
                    Turn down
                  </Button>
                )}
                {(mayAnswer || mayApprove) && (
                  <Button
                    variant="approve"
                    size="sm"
                    loading={working}
                    onClick={() =>
                      void run(swap.id, () =>
                        mayAnswer ? acceptSwap(swap.id) : approveSwap(swap.id),
                      )
                    }
                  >
                    {mayAnswer ? "Agree" : "Approve"}
                  </Button>
                )}
                <RowMenu
                  label={`Actions for ${swap.requester?.name ?? "this"}'s request`}
                  items={[
                    {
                      label: "Withdraw",
                      available:
                        isOpen &&
                        (isRequester || canManageRota) &&
                        !isCounterparty,
                      disabled: working,
                      onSelect: () =>
                        void run(swap.id, () => cancelSwap(swap.id)),
                    },
                  ]}
                />
              </div>
            </li>
          );
        })}
      </ul>

      {declining.value && (
        <DeclineSwapModal
          key={declining.key}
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
    </>
  );
}

/**
 * Turning a swap down.
 *
 * The reason is required, and the API enforces a minimum of three characters.
 * "Declined" with nothing attached is the message that generates a phone call
 * asking why.
 */
export function DeclineSwapModal({
  open,
  swap,
  onClose,
  onDecline,
}: {
  open: boolean;
  swap: ApiSwap;
  onClose: () => void;
  /** Closes the dialog itself: a refusal is said on the row it was about. */
  onDecline: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Turn this down"
      {...(swap.requesterShift
        ? {
            description: `${swap.requester?.name ?? "Somebody"}, ${swap.requesterShift.shiftName}, ${shortDay(swap.requesterShift.date)}`,
          }
        : {})}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Keep it open
          </Button>
          <Button
            variant="accent"
            onClick={() => onDecline(reason.trim())}
            disabled={reason.trim().length < 3}
          >
            Turn down
          </Button>
        </>
      }
    >
      <Field label="Why" help="They will see this." required>
        <Textarea
          rows={3}
          maxLength={300}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="I am on the early that morning."
        />
      </Field>
    </Modal>
  );
}
