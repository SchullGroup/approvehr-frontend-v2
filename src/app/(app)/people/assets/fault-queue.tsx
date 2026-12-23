"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  Field,
  LedgerSection,
  LoadState,
  Modal,
  RowActions,
  StatusLine,
  Textarea,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiRepairRequest, RepairRequestStatus } from "@/lib/api/assets";
import { dayLabel, useRepairActions } from "@/lib/store/assets";

/**
 * Faults people have reported, and the queue somebody works through.
 *
 * `RepairsPanel` beside this is the workshop record: a vendor, a cost, the dates
 * it was away. This is who reported what, and what happens next.
 *
 * Each row offers exactly `nextStatuses`, which the server works out from the
 * lifecycle and from what this reader may do: the first as a button, the rest in
 * the row's menu. A reader who may move nothing gets neither.
 */

/** Open means somebody still owes an answer. */
export const isOpenFault = (request: ApiRepairRequest) =>
  request.closedAt === null && request.status !== "REJECTED";

export function FaultQueuePanel({
  faults,
  title = "Reported faults",
  onMove,
}: {
  faults: {
    requests: readonly ApiRepairRequest[];
    loading: boolean;
    error: unknown;
    reload: () => void;
  };
  title?: string;
  onMove?: (request: ApiRepairRequest, to: RepairRequestStatus) => void;
}) {
  if (!faults.loading && !faults.error && faults.requests.length === 0) {
    return null;
  }
  return (
    <LedgerSection title={title}>
      <LoadState
        loading={faults.loading}
        error={faults.error}
        subject="the reported faults"
        onRetry={faults.reload}
        hasData={faults.requests.length > 0}
        skeleton="list"
      >
        <ul className="divide-y divide-line border-y border-line">
          {faults.requests.map((request) => (
            <FaultRow
              key={request.id}
              request={request}
              {...(onMove ? { onMove } : {})}
            />
          ))}
        </ul>
      </LoadState>
    </LedgerSection>
  );
}

export function FaultRow({
  request,
  onItem = false,
  onMove,
}: {
  request: ApiRepairRequest;
  /** Inside the item's own panel, which has already said which one it is. */
  onItem?: boolean;
  onMove?: (request: ApiRepairRequest, to: RepairRequestStatus) => void;
}) {
  const [first, ...rest] = onMove ? request.nextStatuses : [];
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2.5 py-3">
      <div className="min-w-0 flex-1 basis-full sm:basis-60">
        {!onItem && (
          <p className="text-body-sm font-medium text-ink">
            {request.assetName}
            <span className="tabular ml-2 text-meta font-normal text-muted">
              {request.assetTag}
            </span>
          </p>
        )}
        <p className="text-body-sm text-body">{request.fault}</p>
        <p className="mt-0.5 text-meta text-muted">
          {request.raisedByName} · {dayLabel(request.raisedAt)}
        </p>
        {request.note && (
          <p className="mt-1 text-body-sm text-muted">{request.note}</p>
        )}
      </div>
      {/* The API's wording, never a second copy of the seven. */}
      <StatusLine tone={isOpenFault(request) ? "waiting" : "quiet"}>
        {request.statusLabel}
      </StatusLine>
      {onMove && first && (
        <div className="flex items-center gap-2 max-sm:w-full">
          <Button
            variant="outline"
            size="sm"
            className="max-sm:flex-1"
            onClick={() => onMove(request, first)}
          >
            {ACTION_LABEL[first]}
          </Button>
          <RowActions
            label={`More for ${request.assetName}`}
            items={rest.map((next) => ({
              label: ACTION_LABEL[next],
              onSelect: () => onMove(request, next),
            }))}
          />
        </div>
      )}
    </li>
  );
}

/**
 * What pressing the button will do. `statusLabel` names a state ("In repair");
 * this is the act that gets there.
 */
export const ACTION_LABEL: Record<RepairRequestStatus, string> = {
  REPORTED: "Put back to reported",
  UNDER_REVIEW: "Start looking at it",
  IN_REPAIR: "Send it for repair",
  REPAIR_COMPLETED: "It is repaired",
  RETURNED: "Give it back",
  CLOSED: "Close it",
  REJECTED: "Not a fault",
};

export function MoveFaultDialog({
  request,
  to,
  open,
  onClose,
}: {
  request: ApiRepairRequest;
  to: RepairRequestStatus;
  open: boolean;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const { advance } = useRepairActions();
  const toast = useToast();
  const who = request.raisedByName.split(" ")[0] ?? request.raisedByName;

  const submit = async () => {
    setSaving(true);
    setRefusal(null);
    try {
      await advance(request.id, {
        status: to,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      toast.push({ title: `${who} has been told`, tone: "success" });
      onClose();
    } catch (caught) {
      /* The API's own refusal: it knows the steps and names what it would take. */
      setRefusal(
        caught instanceof ApiError
          ? caught.message
          : "That did not go through. Try again in a moment.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={ACTION_LABEL[to]}
      description={`${request.assetName} · ${request.assetTag}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            onClick={() => void submit()}
          >
            {ACTION_LABEL[to]}
          </Button>
        </>
      }
    >
      <Field label={`A note to ${who}`} optional>
        <Textarea
          value={note}
          rows={3}
          onChange={(event) => setNote(event.target.value)}
          placeholder="With the vendor. They think it is the display cable."
        />
      </Field>
      {refusal && <Callout tone="danger">{refusal}</Callout>}
    </Modal>
  );
}
