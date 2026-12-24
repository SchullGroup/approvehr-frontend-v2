"use client";

import { useState } from "react";
import { Button, Field, Input, Modal } from "@/components/ui";
import {
  PeopleTicks,
  type TickPerson,
} from "@/components/payroll/people-ticks";
import { amountText, koboFrom } from "@/lib/payroll/line-types";

export type ExtraPayroll = {
  employeeIds: string[];
  payDate: string;
  label: string;
  /** For each of them. Null when the amounts are added on the payroll itself. */
  amountKobo: number | null;
};

/**
 * Paying a few people outside the month's payroll.
 *
 * Who first, then what for. Nothing is made until the last button, so closing it leaves nothing
 * behind: it used to start a second payroll for the whole company and then ask who to take off,
 * and cancelling that left everybody about to be paid twice.
 */
export function StartExtraDialog({
  people,
  payDate: startDate,
  me,
  bonuses,
  onClose,
  onStart,
}: {
  people: readonly TickPerson[];
  payDate: string;
  /** Nobody adds to their own pay. */
  me: string | null;
  /** The company pays one-off amounts through payroll. */
  bonuses: boolean;
  onClose: () => void;
  /** Resolves to a refusal to show, or null once the payroll is open. */
  onStart: (input: ExtraPayroll) => Promise<string | null>;
}) {
  const [step, setStep] = useState<"who" | "what">("who");
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [payDate, setPayDate] = useState(startDate);
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const chosen = people.filter((person) => ticked.has(person.employeeId));
  const amountKobo = koboFrom(amount);

  async function start() {
    if (saving || !payDate) return;
    setSaving(true);
    setRefused(null);
    const problem = await onStart({
      employeeIds: chosen.map((person) => person.employeeId),
      payDate,
      /* Named either way: two payrolls called "January 2027" cannot be told apart. */
      label: label.trim() || "Extra pay",
      amountKobo: amountKobo !== null && amountKobo > 0 ? amountKobo : null,
    });
    setSaving(false);
    if (problem === null) onClose();
    else setRefused(problem);
  }

  const who =
    chosen.length === 1 ? chosen[0]!.name : `${String(chosen.length)} people`;

  return (
    <Modal
      open
      onClose={() => {
        if (!saving) onClose();
      }}
      title={step === "who" ? "Who are you paying?" : `Pay ${who}`}
      size="md"
      dismissible={!saving}
      footer={
        step === "who" ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="accent"
              disabled={chosen.length === 0}
              onClick={() => setStep("what")}
            >
              Continue
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="ghost"
              disabled={saving}
              onClick={() => setStep("who")}
            >
              Back
            </Button>
            <Button
              variant="accent"
              loading={saving}
              disabled={!payDate}
              onClick={() => void start()}
            >
              Continue
            </Button>
          </>
        )
      }
    >
      <div key={step} className="motion-swap-in">
        {step === "who" ? (
          <PeopleTicks people={people} ticked={ticked} onChange={setTicked} />
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void start();
            }}
          >
            <Field label="What is it for?" optional>
              <Input
                autoFocus
                value={label}
                maxLength={120}
                placeholder="December bonus"
                disabled={saving}
                onChange={(event) => setLabel(event.target.value)}
              />
            </Field>
            {bonuses && (
              <Field
                label={chosen.length === 1 ? "Amount" : "Amount each"}
                optional
                {...(me !== null && ticked.has(me) && amount !== ""
                  ? { hint: "Somebody else adds yours." }
                  : {})}
              >
                <Input
                  inputMode="decimal"
                  className="tabular"
                  placeholder="₦"
                  value={amount}
                  disabled={saving}
                  onChange={(event) =>
                    setAmount(amountText(event.target.value))
                  }
                />
              </Field>
            )}
            <Field label="Pay day" required>
              <Input
                type="date"
                value={payDate}
                disabled={saving}
                onChange={(event) => setPayDate(event.target.value)}
              />
            </Field>
            {refused && (
              <p role="alert" className="text-body-sm text-warning-text">
                {refused}
              </p>
            )}
            <button type="submit" className="hidden" aria-hidden="true" />
          </form>
        )}
      </div>
    </Modal>
  );
}
