"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  Field,
  Input,
  Modal,
  Money,
  SentScene,
  SuccessDialog,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiAdvance, ApiEligibility } from "@/lib/api/advances";
import { groupAmount } from "@/lib/loans/amount-text";
import { useAdvanceMutations } from "@/lib/store/advances";
import { advanceSentCopy, askLine, money } from "./advance-moments-copy";

/**
 * Asking for pay early: one figure, and what it takes off the next payslip.
 *
 * It ends in what was sent. The page behind is only told when that is closed
 * (`onDone`), because telling it asks for everything on it again.
 */
export function AskForm({
  open,
  eligibility,
  onClose,
  onDone,
}: {
  open: boolean;
  eligibility: ApiEligibility;
  onClose: () => void;
  onDone: () => void;
}) {
  const mutations = useAdvanceMutations();
  const [amount, setAmount] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [sent, setSent] = useState<ApiAdvance | null>(null);

  const { minAmountKobo, feeKobo } = eligibility;
  const mostKobo = eligibility.availableKobo ?? 0;
  const kobo = Math.round((Number(amount.replace(/,/g, "")) || 0) * 100);
  const outside = kobo < minAmountKobo || kobo > mostKobo;
  const wrong = touched && kobo > 0 && outside;

  async function send() {
    setBusy(true);
    setRefused(null);
    try {
      setSent(await mutations.request(kobo));
    } catch (error) {
      setRefused(
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    const { title, line } = advanceSentCopy(sent);
    return (
      <SuccessDialog
        open={open}
        onClose={onDone}
        scene={<SentScene />}
        title={title}
        figure={<Money amount={sent.amountKobo / 100} decimals size="hero" />}
        line={line}
        actions={
          <Button variant="accent" onClick={onDone}>
            Done
          </Button>
        }
      />
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Draw pay early"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={outside}
            onClick={() => void send()}
          >
            Send for approval
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {refused && <Callout tone="danger">{refused}</Callout>}
        <Field
          label="Amount"
          required
          {...(wrong
            ? {
                error: `Between ${money(minAmountKobo)} and ${money(mostKobo)}`,
              }
            : {})}
        >
          <Input
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
              if (kobo > 0 && outside) setTouched(true);
            }}
            onBlur={() => {
              setAmount(groupAmount);
              setTouched(true);
            }}
          />
        </Field>
        {!wrong && (
          <p className="text-body-sm text-body">
            {kobo > 0 && !outside
              ? askLine(kobo, feeKobo)
              : `Up to ${money(mostKobo)}`}
          </p>
        )}
      </div>
    </Modal>
  );
}
