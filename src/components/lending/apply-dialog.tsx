"use client";

import { useState } from "react";
import {
  Button,
  Checkbox,
  Field,
  Input,
  Modal,
  SegmentedControl,
  Select,
  SuccessMoment,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { lendingApi, type ApiLenderOption } from "@/lib/api/lending";
import { useOpenSession } from "@/lib/use-open-session";
import { monthsText, nairaText } from "@/lib/lending/words";

/**
 * Apply for a loan: two short steps in a dialog.
 *
 * 1. How much, over how many months. The limit is a quiet hint and one chip fills it in.
 * 2. The lender's terms (word for word, as the platform published them), the agreement to send
 *    details for an eligibility check, and the BVN when it has not been given before.
 *
 * Errors appear on the field as the person types, not on press. The application is sent with a
 * fresh idempotency key; the BVN consent is recorded first when it is not yet.
 */
export function ApplyDialog(props: {
  open: boolean;
  onClose: () => void;
  /** Lenders this person can apply to now. */
  lenders: ApiLenderOption[];
  /** Start on this lender. */
  lenderId?: string | undefined;
  consented: boolean;
  consentVersion: string;
  onSent: () => void;
}) {
  const session = useOpenSession(props.open);
  return <ApplyForm key={session} {...props} />;
}

const SIX_OR_FEWER = 6;

function ApplyForm({
  open,
  onClose,
  lenders,
  lenderId,
  consented,
  consentVersion,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  lenders: ApiLenderOption[];
  lenderId?: string | undefined;
  consented: boolean;
  consentVersion: string;
  onSent: () => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [chosen, setChosen] = useState(lenderId ?? lenders[0]?.lenderId ?? "");
  const lender = lenders.find((l) => l.lenderId === chosen) ?? lenders[0];
  const [amount, setAmount] = useState("");
  const [term, setTerm] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [bvn, setBvn] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (!lender) return null;
  const { terms, eligibility } = lender;
  const months = Array.from(
    { length: Math.max(terms.maxTermMonths - terms.minTermMonths + 1, 1) },
    (_, i) => terms.minTermMonths + i,
  );
  const selectedTerm =
    term !== null && months.includes(Number(term))
      ? term
      : String(terms.minTermMonths);

  /* What a person can borrow is the lower of their limit and what the lender lends. */
  const most = Math.min(eligibility.limit.limitKobo, terms.maxAmountKobo);
  const naira = Number(amount);
  const kobo = Math.round(naira * 100);

  function amountProblem(): string | null {
    if (amount.trim() === "") return null;
    if (!Number.isFinite(naira) || naira <= 0) {
      return "Enter the amount you want to borrow.";
    }
    if (kobo < terms.minAmountKobo || kobo > terms.maxAmountKobo) {
      return `${lender?.name} lends between ${nairaText(terms.minAmountKobo)} and ${nairaText(terms.maxAmountKobo)}.`;
    }
    if (kobo > eligibility.limit.limitKobo) {
      return `Your limit with ${lender?.name} is ${nairaText(eligibility.limit.limitKobo)}.`;
    }
    return null;
  }
  const amountError = amountProblem();
  const amountReady = amount.trim() !== "" && amountError === null;
  const bvnError =
    !consented && bvn !== "" && !/^\d{11}$/.test(bvn)
      ? "Your BVN is eleven digits."
      : null;
  const detailsReady = agreed && (consented || /^\d{11}$/.test(bvn));

  function close() {
    if (busy) return;
    onClose();
    if (sent) onSent();
  }

  async function send() {
    if (!lender || !detailsReady || !amountReady) return;
    setBusy(true);
    setProblem(null);
    try {
      if (!consented) await lendingApi.consent(bvn, consentVersion);
      await lendingApi.apply({
        lenderId: lender.lenderId,
        amountKobo: kobo,
        termMonths: Number(selectedTerm),
        idempotencyKey: crypto.randomUUID(),
      });
      setSent(true);
    } catch (caught) {
      setProblem(
        caught instanceof ApiError
          ? caught.message
          : "Could not send your application.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <Modal
        open={open}
        onClose={close}
        title={`Borrow from ${lender.name}`}
        size="md"
        footer={
          <Button variant="accent" onClick={close}>
            Done
          </Button>
        }
      >
        <SuccessMoment
          align="center"
          title={`Sent to ${lender.name}`}
          lead={`You asked for ${nairaText(kobo)} over ${monthsText(Number(selectedTerm))}. We will tell you when they answer.`}
        />
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={`Borrow from ${lender.name}`}
      description={step === 1 ? "Step 1 of 2" : "Step 2 of 2"}
      /* What was typed on the first step is no longer on the screen. */
      unsaved={step === 2 ? true : undefined}
      size="md"
      footer={
        step === 1 ? (
          <>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="accent"
              onClick={() => setStep(2)}
              disabled={!amountReady}
            >
              Continue
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={() => setStep(1)} disabled={busy}>
              Back
            </Button>
            <Button
              variant="accent"
              onClick={() => void send()}
              disabled={!detailsReady}
              loading={busy}
            >
              Send to {lender.name}
            </Button>
          </>
        )
      }
    >
      {step === 1 ? (
        <div className="flex flex-col gap-4">
          {lenders.length > 1 ? (
            <Field label="Partner">
              <Select
                value={lender.lenderId}
                onChange={(event) => setChosen(event.target.value)}
              >
                {lenders.map((l) => (
                  <option key={l.lenderId} value={l.lenderId}>
                    {l.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field
            label="Amount you want (₦)"
            error={amountError ?? undefined}
            help={`Your limit with ${lender.name} is ${nairaText(eligibility.limit.limitKobo)}.`}
          >
            <Input
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          {most >= terms.minAmountKobo ? (
            <div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAmount(String(most / 100))}
              >
                Borrow up to {nairaText(most)}
              </Button>
            </div>
          ) : null}
          {months.length <= SIX_OR_FEWER ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-body-sm font-medium text-ink">
                Months to repay
              </span>
              <SegmentedControl
                label="Months to repay"
                value={selectedTerm}
                onChange={setTerm}
                options={months.map((m) => ({
                  value: String(m),
                  label: String(m),
                }))}
              />
            </div>
          ) : (
            <Field label="Months to repay">
              <Select
                value={selectedTerm}
                onChange={(event) => setTerm(event.target.value)}
              >
                {months.map((m) => (
                  <option key={m} value={m}>
                    {monthsText(m)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <section aria-label={`Terms from ${lender.name}`}>
            <h3 className="text-body-sm font-semibold text-ink">
              Terms from {lender.name}
            </h3>
            <div className="mt-2 flex max-h-56 flex-col gap-2 overflow-y-auto rounded-md border border-line p-3 text-body-sm">
              {(lender.borrowerTerms ?? "")
                .split(/\n\s*\n/)
                .filter((paragraph) => paragraph.trim() !== "")
                .map((paragraph, index) => (
                  <p key={index} className="whitespace-pre-line text-muted">
                    {paragraph.trim()}
                  </p>
                ))}
            </div>
          </section>
          <Checkbox
            label={`I have read these terms and agree to send my details to ${lender.name} for an eligibility check.`}
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
          />
          {!consented ? (
            <Field
              label="Your BVN"
              required
              error={bvnError ?? undefined}
              help="Stored encrypted. Only the last four digits are shown again."
            >
              <Input
                inputMode="numeric"
                autoComplete="off"
                maxLength={11}
                value={bvn}
                onChange={(event) =>
                  setBvn(event.target.value.replace(/\D/g, ""))
                }
              />
            </Field>
          ) : null}
          {problem ? (
            <p role="alert" className="text-body-sm text-ink">
              {problem}
            </p>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
