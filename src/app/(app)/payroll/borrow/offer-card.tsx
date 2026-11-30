"use client";

import { useState } from "react";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  DescriptionList,
  Illustration,
  Modal,
  Money,
  SuccessMoment,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { ApiError } from "@/lib/api/client";
import type { ApiApplication, ApiOffer } from "@/lib/api/lending";
import { monthlyRateLabel, yearlyRateLabel } from "@/lib/lending/estimate";
import { useLendingMutations } from "@/lib/store/lending";
import { acceptedCopy, dayOf } from "./borrow-copy";

/**
 * An offer, laid out as the key facts a bank must show, and the one button that
 * makes it a loan.
 *
 * ## Nothing here is the lender's own arithmetic
 *
 * The API rebuilds the offer and compares it kobo for kobo before it is stored,
 * and the yearly rate is the API's. What this card prints is what was checked.
 *
 * ## The words are the API's
 *
 * `offer.consentText` is the sentence the API hashes when it is accepted. It is
 * printed as it came and is the label on the box, so the record on file is of
 * what was on the screen.
 *
 * ## Taking it is not being paid
 *
 * Accepting makes the loan. The money moves when the lender pays it out, and
 * the sentence after accepting says so.
 */

const ONE_NAIRA = 100;

export function OfferCard({
  application,
  offer,
  onDone,
}: {
  application: Pick<ApiApplication, "lender">;
  offer: ApiOffer;
  onDone: () => void;
}) {
  const mutations = useLendingMutations();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [taken, setTaken] = useState(false);
  const moment = acceptedCopy({
    netPayoutKobo: offer.netPayoutKobo,
    termMonths: offer.termMonths,
    lender: application.lender,
  });

  const instalments = offer.schedule;
  const even = instalments.every(
    (line) => line.amountKobo === instalments[0]?.amountKobo,
  );

  return (
    <Card>
      <CardHeader
        level={2}
        title={`Your offer from ${application.lender}`}
        description={`Open until ${dayOf(offer.expiresAt)}. If you do nothing, it runs out and nothing is taken.`}
        action={<Badge tone="success">Offer ready</Badge>}
      />
      <CardBody className="flex flex-col gap-5">
        <DescriptionList
          layout="rows"
          columns={1}
          items={[
            {
              term: "You borrow",
              value: (
                <Money amount={offer.principalKobo / ONE_NAIRA} decimals />
              ),
            },
            {
              term: "Fee, taken from the loan",
              value: <Money amount={offer.loanFeeKobo / ONE_NAIRA} decimals />,
            },
            {
              term: "Paid into your bank account",
              value: (
                <strong>
                  <Money amount={offer.netPayoutKobo / ONE_NAIRA} decimals />
                </strong>
              ),
            },
            {
              term: "Interest",
              value: `${monthlyRateLabel(offer.monthlyRateBp)} a month, on the amount you borrow`,
            },
            {
              term: "You repay in all",
              value: (
                <strong>
                  <Money
                    amount={offer.totalRepayableKobo / ONE_NAIRA}
                    decimals
                  />{" "}
                  over {String(offer.termMonths)} months
                </strong>
              ),
            },
            {
              term: "Yearly rate",
              value: (
                <span className="inline-flex items-center gap-1">
                  {yearlyRateLabel(offer.apr)}
                  <InfoTooltip
                    id={`apr-${offer.id}`}
                    label="What the yearly rate means"
                    text="The true cost of this loan over a year, counting the fee, and the fact that you pay a little back each month. It is the figure to use when you compare with a bank."
                  />
                </span>
              ),
            },
          ]}
        />

        <div className="flex flex-col gap-2">
          <p className="text-body-sm font-medium text-body">How you repay it</p>
          <p className="text-body-sm text-body">
            {even ? (
              <>
                {String(instalments.length)} instalments of{" "}
                <Money
                  amount={(instalments[0]?.amountKobo ?? 0) / ONE_NAIRA}
                  decimals
                />
                .
              </>
            ) : (
              <>
                {String(instalments.length)} instalments:{" "}
                {instalments.map((line, index) => (
                  <span key={line.sequence}>
                    {index > 0 ? ", " : ""}
                    <Money amount={line.amountKobo / ONE_NAIRA} decimals />
                  </span>
                ))}
                .
              </>
            )}{" "}
            One is taken from your payslip each month, starting after the money
            reaches you.
          </p>
        </div>

        <blockquote className="rounded-lg border border-line bg-surface-sunken p-4 text-body-sm text-body">
          {offer.consentText}
        </blockquote>

        <Checkbox
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
          label="I have read this and I agree."
        />

        {failure && (
          <Callout tone="danger" title="That did not go through">
            {failure}
          </Callout>
        )}

        <div>
          <Button
            variant="accent"
            loading={busy}
            disabled={!agreed}
            onClick={() => {
              void (async () => {
                setBusy(true);
                setFailure(null);
                try {
                  await mutations.acceptOffer(offer.id);
                  setTaken(true);
                } catch (error) {
                  setFailure(
                    error instanceof ApiError
                      ? error.message
                      : "Something went wrong. Nothing has been taken. Try again.",
                  );
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            Accept and take the loan
          </Button>
        </div>
      </CardBody>

      {/* Kept mounted so it can play its own exit; `taken` is the signal. */}
      <Modal open={taken} onClose={onDone} title="Loan accepted" size="sm">
        <SuccessMoment
          headingLevel={3}
          align="center"
          art={<Illustration name="on-phone" height={128} />}
          focusHeading
          title={moment.title}
          lead={moment.lead}
          details={moment.details}
          actions={
            <Button variant="accent" onClick={onDone}>
              Done
            </Button>
          }
        />
      </Modal>
    </Card>
  );
}
