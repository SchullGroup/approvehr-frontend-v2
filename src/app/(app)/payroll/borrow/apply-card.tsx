"use client";

import { useState } from "react";
import { HandCoins, ShieldCheck } from "lucide-react";
import {
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  Field,
  Input,
  Money,
  SegmentedControl,
} from "@/components/ui";
import { formatMoney, moneyHiddenNow } from "@/components/ui/money-format";
import { ApiError } from "@/lib/api/client";
import type { ApiEligibility, ApiRateCard } from "@/lib/api/lending";
import { estimateFor } from "@/lib/lending/estimate";
import { useLendingMutations } from "@/lib/store/lending";

/**
 * The two cards that stand between somebody and an offer: agreeing to share
 * their details, then saying how much.
 *
 * Neither shows a figure the lender has not committed to as if it had. What is
 * shown before an application is a range, worded "about", and the real cost is
 * on the offer.
 */

const ONE_NAIRA = 100;
const DEFAULT_TERM = 3;

/** A new key for a new attempt: the same press twice is one application. */
const newKey = (): string =>
  `borrow-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const sentenceOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "Something went wrong. Try again.";

// ---------------------------------------------------------------------------
// Why not
// ---------------------------------------------------------------------------

/** Every "no" is a sentence the person can act on. The API writes them. */
export function NotEligibleCard({ reasons }: { reasons: readonly string[] }) {
  return (
    <Card>
      <CardHeader
        level={2}
        title="You cannot borrow right now"
        description="Here is what stands in the way."
      />
      <CardBody>
        <ul className="flex flex-col gap-2">
          {reasons.map((reason) => (
            <li key={reason} className="text-body-sm text-body">
              {reason}
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Consent
// ---------------------------------------------------------------------------

/** What a lender is told, in words. Kept beside the sentence it explains. */
const SHARED = [
  "Your name, phone number, email and date of birth",
  "Your BVN",
  "Your company's name, when you started and your type of employment",
  "Your take-home pay for the last three months, and what is already taken from it each month",
  "The bank account your pay goes to",
];

export function ConsentCard({
  lenderNames,
  limitKobo,
  consentVersion,
  onDone,
}: {
  lenderNames: readonly string[];
  limitKobo: number;
  consentVersion: string;
  onDone: () => void;
}) {
  const mutations = useLendingMutations();
  const [bvn, setBvn] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const who = lenderNames.join(" and ");
  const valid = /^\d{11}$/.test(bvn);

  return (
    <Card>
      <CardHeader
        level={2}
        title="Before you borrow"
        description={`You could borrow up to ${formatMoney(limitKobo / ONE_NAIRA)} from ${who}.`}
      />
      <CardBody className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <p className="text-body-sm font-medium text-body">
            To work out an offer, {who} needs to see:
          </p>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {SHARED.map((line) => (
              <li key={line} className="text-body-sm text-body">
                {line}
              </li>
            ))}
          </ul>
          <p className="text-meta text-faint">
            Nobody is sent your performance, attendance or notes from HR.
          </p>
        </div>

        <Field
          label="Your BVN"
          help="Eleven digits. To find it, dial *565*0# on the phone number your bank has for you."
        >
          <Input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={11}
            value={bvn}
            onChange={(event) =>
              setBvn(event.target.value.replace(/\D/g, "").slice(0, 11))
            }
          />
        </Field>

        <p className="text-meta text-faint">
          <ShieldCheck
            aria-hidden="true"
            className="mr-1 inline size-4 align-text-bottom"
          />
          Your BVN is locked away. Only its last four digits are ever shown, and
          it is sent to the lender you apply to and nobody else.
        </p>

        <Checkbox
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
          label={`I agree to ApproveHR sharing these details with ${who} so they can make me an offer.`}
        />

        {failure && (
          <Callout tone="danger" title="That was refused">
            {failure}
          </Callout>
        )}

        <div>
          <Button
            variant="accent"
            loading={busy}
            disabled={!valid || !agreed}
            onClick={() => {
              void (async () => {
                setBusy(true);
                setFailure(null);
                try {
                  await mutations.consent(bvn, consentVersion);
                  setBvn("");
                  onDone();
                } catch (error) {
                  setFailure(sentenceOf(error));
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            Agree and continue
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// How much
// ---------------------------------------------------------------------------

export function ApplyCard({
  lenderId,
  lenderName,
  eligibility,
  terms,
  onApplied,
}: {
  lenderId: string;
  lenderName: string;
  eligibility: ApiEligibility;
  terms: ApiRateCard;
  onApplied: () => void;
}) {
  const mutations = useLendingMutations();
  const { limitKobo } = eligibility.limit;
  const minKobo = Math.max(terms.minAmountKobo ?? ONE_NAIRA, ONE_NAIRA);

  const minTerm = terms.minTermMonths ?? DEFAULT_TERM;
  const maxTerm = Math.min(terms.maxTermMonths ?? DEFAULT_TERM, minTerm + 5);
  const termOptions = Array.from(
    { length: Math.max(1, maxTerm - minTerm + 1) },
    (_, i) => minTerm + i,
  );
  const [term, setTerm] = useState(
    termOptions.includes(DEFAULT_TERM) ? DEFAULT_TERM : (termOptions[0] ?? 1),
  );

  const [amount, setAmount] = useState("");
  const [key, setKey] = useState(newKey);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const kobo = Math.round((Number(amount.replace(/,/g, "")) || 0) * ONE_NAIRA);
  const wholeNaira = kobo % ONE_NAIRA === 0;
  const inRange = kobo >= minKobo && kobo <= limitKobo;
  const estimate = kobo > 0 && inRange ? estimateFor(kobo, term, terms) : null;

  return (
    <Card>
      <CardHeader
        level={2}
        title="How much do you want to borrow?"
        description={`You can borrow up to ${formatMoney(limitKobo / ONE_NAIRA)} from ${lenderName}.`}
        action={<HandCoins aria-hidden="true" className="size-5 text-faint" />}
      />
      <CardBody className="flex flex-col gap-4">
        <Field
          label="Amount"
          help={`Between ${formatMoney(minKobo / ONE_NAIRA)} and ${formatMoney(limitKobo / ONE_NAIRA)}.`}
          {...(amount !== "" && !inRange
            ? {
                error:
                  kobo > limitKobo
                    ? `The most you can borrow is ${formatMoney(limitKobo / ONE_NAIRA)}.`
                    : `The smallest loan is ${formatMoney(minKobo / ONE_NAIRA)}.`,
              }
            : {})}
        >
          <Input
            inputMode="decimal"
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
              setKey(newKey());
            }}
            placeholder={
              moneyHiddenNow()
                ? ""
                : String(Math.floor(limitKobo / ONE_NAIRA / 2))
            }
          />
        </Field>

        {termOptions.length > 1 && (
          <Field label="Repay over">
            <SegmentedControl
              label="Months to repay"
              value={String(term)}
              onChange={(next) => {
                setTerm(Number(next));
                setKey(newKey());
              }}
              options={termOptions.map((months) => ({
                value: String(months),
                label: `${String(months)} ${months === 1 ? "month" : "months"}`,
              }))}
            />
          </Field>
        )}

        {estimate && (
          <p className="text-body-sm text-body">
            <span className="font-medium">What it may cost: </span>
            about{" "}
            {estimate.fromKobo === estimate.toKobo ? (
              <Money amount={estimate.toKobo / ONE_NAIRA} />
            ) : (
              <>
                <Money amount={estimate.fromKobo / ONE_NAIRA} /> to{" "}
                <Money amount={estimate.toKobo / ONE_NAIRA} />
              </>
            )}{" "}
            a month for {String(term)} months.
            {estimate.feeUpToKobo > 0 && (
              <>
                {" "}
                A fee of up to{" "}
                <Money amount={estimate.feeUpToKobo / ONE_NAIRA} /> is taken
                from the loan before it reaches your account.
              </>
            )}{" "}
            This is a guide. {lenderName} shows you the exact cost before you
            agree to anything.
          </p>
        )}

        {failure && (
          <Callout tone="danger" title="That was refused">
            {failure}
          </Callout>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="accent"
            loading={busy}
            disabled={!inRange || !wholeNaira}
            onClick={() => {
              void (async () => {
                setBusy(true);
                setFailure(null);
                try {
                  await mutations.apply({
                    lenderId,
                    amountKobo: kobo,
                    termMonths: term,
                    idempotencyKey: key,
                  });
                  setAmount("");
                  setKey(newKey());
                  onApplied();
                } catch (error) {
                  setFailure(sentenceOf(error));
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            See my offer
          </Button>
          <span className="text-meta text-faint">
            Nothing is taken from you until you accept an offer.
          </span>
        </div>
      </CardBody>
    </Card>
  );
}
