"use client";

import { useState } from "react";
import { Button, Field, Modal, Textarea, useToast } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiEmploymentChangeRow } from "@/lib/api/endpoints";
import { useEmploymentChangeActions } from "@/lib/store/employment-changes";
import { useOrgTimezone } from "@/lib/store/session";
import { readableDate } from "@/lib/audit/language";
import { todayIn } from "@/lib/time";
import { summarise } from "./changes-screen";

/**
 * Agree to a proposed change, turn it down, or withdraw one already agreed.
 *
 * One dialog for both, because which answers it offers is decided by the row's own
 * status and not by which button opened it.
 *
 * It says when the record moves, because that is the part people get wrong, and it is
 * not always later: a change whose day is today or has gone past is written the moment
 * somebody agrees (UAT 24 Dec 2026).
 */
export function DecideChangeDialog({
  row,
  onClose,
}: {
  row: ApiEmploymentChangeRow;
  onClose: () => void;
}) {
  const { decide, cancel, readOnly } = useEmploymentChangeActions();
  const toast = useToast();
  const timeZone = useOrgTimezone();

  const scheduled = row.status === "SCHEDULED";
  const today = todayIn(timeZone);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [unsaid, setUnsaid] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function run(action: "approve" | "decline" | "withdraw") {
    const said = note.trim();
    if (action !== "approve" && !said) {
      setUnsaid(true);
      return;
    }
    setSaving(true);
    setFailure(null);
    const what = `${row.name}'s ${row.kindLabel.toLowerCase()}`;
    try {
      if (action === "approve") {
        const result = await decide(row.id, true, said || undefined);
        toast.push({
          tone: "success",
          title: result.appliedAt
            ? `${what} is on their record`
            : `${what} starts ${readableDate(row.effectiveOn)}`,
        });
      } else if (action === "decline") {
        await decide(row.id, false, said);
        toast.push({ tone: "info", title: `Turned down for ${row.name}` });
      } else {
        await cancel(row.id, said);
        toast.push({ tone: "info", title: `Withdrawn for ${row.name}` });
      }
      onClose();
    } catch (error) {
      setFailure(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Something went wrong. Try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${row.kindLabel}, ${row.name}`}
      description={summarise(row)}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          {scheduled ? (
            <Button
              variant="danger"
              disabled={readOnly}
              loading={saving}
              onClick={() => void run("withdraw")}
            >
              Withdraw it
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                disabled={saving || readOnly}
                onClick={() => void run("decline")}
              >
                Turn it down
              </Button>
              <Button
                variant="accent"
                disabled={readOnly}
                loading={saving}
                onClick={() => void run("approve")}
              >
                Agree to it
              </Button>
            </>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <p className="text-body-md text-ink">
          {scheduled
            ? `Agreed, and due to start ${readableDate(row.effectiveOn)}. Withdrawing it leaves their record as it is.`
            : row.effectiveOn === today
              ? "This starts today, so their record changes as soon as you agree."
              : row.effectiveOn < today
                ? `This was to start ${readableDate(row.effectiveOn)}, so their record changes as soon as you agree.`
                : `Their record changes on ${readableDate(row.effectiveOn)}. Until then it stays as it is.`}
        </p>

        {row.note && (
          <div>
            <p className="text-meta text-muted">Reason given</p>
            <p className="text-body-sm text-body">{row.note}</p>
          </div>
        )}

        <Field
          label={scheduled ? "Why it is being withdrawn" : "Note"}
          error={
            unsaid && !note.trim()
              ? scheduled
                ? "Say why it is being withdrawn."
                : "Say why it is being turned down."
              : undefined
          }
          {...(scheduled ? {} : { help: "Needed only to turn it down." })}
        >
          <Textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.currentTarget.value)}
          />
        </Field>

        {failure && (
          <p role="alert" className="text-body-sm text-ink">
            {failure}
          </p>
        )}
      </div>
    </Modal>
  );
}
