"use client";

import { useState } from "react";
import { Mail } from "lucide-react";
import { Button, ConfirmDialog, useToast } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { PayslipSendOutcome } from "@/lib/api/payroll";
import { useCan } from "@/lib/permissions";
import { usePayrollActions } from "@/lib/store/payroll";

/**
 * What a one-person send says, in a sentence for the toast.
 *
 * The API answers a send with counts and names, not a status: a person with no
 * address and a provider that would not take the message are both ordinary
 * outcomes, and each has its own next step. Only the first of each is read,
 * because this sends exactly one payslip.
 */
export function emailOneWords(
  outcome: PayslipSendOutcome,
  name: string,
): { tone: "success" | "danger"; title: string; detail?: string } {
  if (outcome.sent > 0) {
    return { tone: "success", title: `Payslip emailed to ${name}` };
  }
  if (outcome.noEmail.length > 0) {
    return {
      tone: "danger",
      title: `${name} has no email address on file`,
      detail: "Add a work email to their record, then send it again.",
    };
  }
  const failed = outcome.failed[0];
  return {
    tone: "danger",
    title: "The payslip was not sent",
    ...(failed ? { detail: failed.reason } : {}),
  };
}

/**
 * Email this one person's payslip, from the payslip itself.
 *
 * The run's "Send payslips" reaches everybody who has not had theirs. This is
 * for the one that did not arrive, bounced, or had to be corrected: open it,
 * send it, and nobody else is touched. It sends again even if this one has been
 * sent before, because pressing it on purpose is the whole request.
 *
 * Absent rather than disabled when it cannot work: not connected, the run not
 * approved (the API refuses a draft, and an email cannot be taken back), or a
 * reader who may not run payroll.
 */
export function EmailOnePayslip({
  runId,
  employeeId,
  name,
  approved,
  emailedAt,
}: {
  runId: string;
  employeeId: string;
  name: string;
  approved: boolean;
  /** When it last went, or null if it never has. Only changes the button's wording. */
  emailedAt: string | null;
}) {
  const mayRun = useCan("RUN_PAYROLL");
  const actions = usePayrollActions();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sentNow, setSentNow] = useState(false);

  if (!mayRun || !approved) return null;

  const first = name.split(" ")[0] ?? name;
  const again = sentNow || emailedAt !== null;

  async function send() {
    setBusy(true);
    try {
      const outcome = await actions.sendPayslips(runId, {
        employeeIds: [employeeId],
        resend: true,
      });
      const words = emailOneWords(outcome, name);
      toast.push(words);
      if (outcome.sent > 0) setSentNow(true);
    } catch (error) {
      toast.push({
        tone: "danger",
        title: "The payslip was not sent",
        detail:
          error instanceof ApiError
            ? error.message
            : "Nothing was sent. Try again.",
      });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => setConfirming(true)}
        loading={busy}
      >
        {!busy && <Mail aria-hidden="true" className="size-3.5" />}
        {again ? "Email again" : "Email this payslip"}
      </Button>
      <ConfirmDialog
        open={confirming}
        onClose={() => {
          if (!busy) setConfirming(false);
        }}
        onConfirm={() => void send()}
        title={`Email ${first}'s payslip?`}
        body={
          again
            ? "It has been sent before. This sends it again."
            : "It goes to the work email on their record, as a PDF."
        }
        confirmLabel="Send it"
        cancelLabel="Not now"
        tone="primary"
        loading={busy}
      />
    </>
  );
}
