"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  Field,
  LoadState,
  Modal,
  Money,
  Textarea,
  useToast,
  Card,
  CardBody,
  CardHeader,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiReviewItem } from "@/lib/api/lending";
import { useLendingMutations, useReviewQueue } from "@/lib/store/lending";

/**
 * Applications waiting on the pilot reviewer.
 *
 * What a reviewer needs to decide: the amount, and whether it is sensible
 * against what the person earns and already repays. Nothing else: no lender, no
 * offer, no reason a lender gave. Declining here tells the person their company
 * did not approve it, in those words and no others.
 */

const ONE_NAIRA = 100;

const sentenceOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "Something went wrong. Try again.";

/**
 * The queue is read by the screen, which also counts it on the tab, so deciding
 * one here updates the count and the list from the same answer.
 */
export function ReviewTab({
  read,
}: {
  read: ReturnType<typeof useReviewQueue>;
}) {
  const mutations = useLendingMutations();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [declining, setDeclining] = useState<ApiReviewItem | null>(null);

  if (read.error || read.loading || !read.data) {
    return (
      <LoadState
        loading={read.loading}
        error={read.error}
        subject="the applications waiting on you"
        onRetry={read.reload}
        skeleton="list"
      >
        {null}
      </LoadState>
    );
  }
  if (read.data.length === 0) {
    return (
      <Callout tone="success" title="Nothing waiting on you">
        No application is waiting for review.
      </Callout>
    );
  }

  const approve = async (item: ApiReviewItem) => {
    setBusy(item.id);
    try {
      await mutations.review(item.id, "approve");
      toast.push({
        tone: "success",
        title: `Approved. ${item.employee}'s application has gone to the lender.`,
      });
      read.reload();
    } catch (error) {
      toast.push({ tone: "danger", title: sentenceOf(error) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader
        level={2}
        title="Waiting on you"
        description="Check the amount against what they earn and already repay. You do not see what the lender will offer."
      />
      <CardBody className="flex flex-col gap-3">
        {read.data.map((item) => (
          <div
            key={item.id}
            className="flex flex-wrap items-center gap-3 border-b border-line pb-3 last:border-0"
          >
            <div className="min-w-0 flex-1">
              <p className="text-body-sm font-medium text-body">
                {item.employee}{" "}
                <span className="text-faint">({item.employeeNo})</span>
              </p>
              <p className="text-meta text-faint">
                {item.netPayKobo !== null && (
                  <>
                    Take-home <Money amount={item.netPayKobo / ONE_NAIRA} />
                  </>
                )}
                {item.existingMonthlyDeductionsKobo !== null && (
                  <>
                    {" "}
                    · already repaying{" "}
                    <Money
                      amount={item.existingMonthlyDeductionsKobo / ONE_NAIRA}
                    />{" "}
                    a month
                  </>
                )}
                {item.limitKobo !== null && (
                  <>
                    {" "}
                    · can borrow up to{" "}
                    <Money amount={item.limitKobo / ONE_NAIRA} />
                  </>
                )}
                {item.monthsOnPayroll !== null && (
                  <> · {String(item.monthsOnPayroll)} paid months</>
                )}
              </p>
            </div>
            <span className="text-body-sm text-body">
              <Money amount={item.amountKobo / ONE_NAIRA} decimals size="lg" />{" "}
              over {String(item.termMonths)} months
            </span>
            <Button
              variant="approve"
              size="sm"
              loading={busy === item.id}
              disabled={busy !== null && busy !== item.id}
              onClick={() => void approve(item)}
            >
              Approve
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy !== null}
              onClick={() => setDeclining(item)}
            >
              Decline
            </Button>
          </div>
        ))}
      </CardBody>
      <DeclineDialog
        item={declining}
        onClose={() => setDeclining(null)}
        onDone={() => {
          setDeclining(null);
          read.reload();
        }}
      />
    </Card>
  );
}

function DeclineDialog({
  item,
  onClose,
  onDone,
}: {
  item: ApiReviewItem | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const mutations = useLendingMutations();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  return (
    <Modal
      open={item !== null}
      onClose={onClose}
      title={item ? `Decline ${item.employee}'s application` : "Decline"}
      description="They are told their company did not approve it. Your note is kept on the record and is not shown to them or to the lender."
      footer={
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            loading={busy}
            disabled={!item}
            onClick={() => {
              if (!item) return;
              void (async () => {
                setBusy(true);
                setFailure(null);
                try {
                  await mutations.review(item.id, "decline", note.trim());
                  setNote("");
                  onDone();
                } catch (error) {
                  setFailure(sentenceOf(error));
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            Decline it
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Note (optional)">
          <Textarea
            value={note}
            maxLength={500}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        {failure && (
          <Callout tone="danger" title="That was refused">
            {failure}
          </Callout>
        )}
      </div>
    </Modal>
  );
}
