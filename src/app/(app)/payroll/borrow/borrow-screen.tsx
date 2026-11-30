"use client";

import { useEffect, useState } from "react";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  Disclosure,
  EmptyState,
  LoadState,
  RadioCard,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import type { ApiMyLending } from "@/lib/api/lending";
import { useLendingMutations, useMyLending } from "@/lib/store/lending";
import { useSession } from "@/lib/store/session";
import { ApplyCard, ConsentCard, NotEligibleCard } from "./apply-card";
import {
  applicationCopy,
  isClosedLoan,
  isLive,
  isWaiting,
} from "./borrow-copy";
import { LoanCard } from "./loan-card";
import { OfferCard } from "./offer-card";

/**
 * Borrow: a loan from a licensed lender, repaid from the payslip.
 *
 * One page, top to bottom in the order a person needs it: money that is already
 * coming off their pay, then whatever is in progress (an offer to read, a
 * decision awaited), then how to start a new one. A question already answered is
 * not asked again, so the "start one" card is only there when nothing is in
 * flight.
 *
 * ## What it never shows
 *
 * Only the person's own. There is no list of other people's applications, and
 * the lender's reason for a "no" comes back to the borrower alone, as a
 * sentence meant for them.
 *
 * ## Where it waits
 *
 * A lender may take a minute or a day. While anything is on its way the page
 * asks again every fifteen seconds, and the lender's own message reaches the
 * person's notifications whether or not the page is open.
 */

const POLL_MS = 15_000;

export function BorrowScreen() {
  const { isConnected } = useSession();
  const mutations = useLendingMutations();
  const mine = useMyLending();
  const { reload } = mine;

  const data = mine.data;
  const waiting =
    data !== null &&
    (data.applications.some((a) => isWaiting(a.status)) ||
      data.loans.some((l) => l.status === "AWAITING_PAYOUT"));

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(reload, POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, reload]);

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/payroll", label: "Payroll" }]}
        title="Borrow"
        meta={
          <span className="text-meta text-faint">
            Borrow from a licensed lender. It is paid back from your payslip.
          </span>
        }
        action={
          waiting ? (
            <Button size="sm" variant="secondary" onClick={reload}>
              Check again
            </Button>
          ) : undefined
        }
      />
      <PageBody>
        {!isConnected ? (
          <Callout tone="info" title="This needs the API">
            {mutations.refusal}
          </Callout>
        ) : mine.error || mine.loading || !data ? (
          <LoadState
            loading={mine.loading}
            error={mine.error}
            subject="your loans"
            onRetry={mine.reload}
            skeleton="detail"
          >
            {null}
          </LoadState>
        ) : !data.available ? (
          <EmptyState
            title="Borrowing is not switched on"
            description="Your company has not switched on loans from a lender. Ask your HR team if it is planned."
          />
        ) : (
          <Loaded data={data} onChanged={mine.reload} />
        )}
      </PageBody>
    </>
  );
}

function Loaded({
  data,
  onChanged,
}: {
  data: ApiMyLending;
  onChanged: () => void;
}) {
  const [chosen, setChosen] = useState<string | null>(null);

  const live = data.applications.filter((a) => isLive(a.status));
  const finished = data.applications.filter((a) => !isLive(a.status));
  const openLoans = data.loans.filter((l) => !isClosedLoan(l.status));
  const closedLoans = data.loans.filter((l) => isClosedLoan(l.status));
  /* The newest application, when it did not end well and nothing has been
     started since: said first, so a "no" is not found by scrolling. */
  const latest = data.applications[0];
  const lastNo =
    latest && !isLive(latest.status) && latest.status !== "ACCEPTED"
      ? latest
      : null;
  const earlier = finished.filter((a) => a.id !== lastNo?.id);

  const lender =
    data.lenders.find((l) => l.lenderId === chosen) ?? data.lenders[0];

  return (
    <div className="flex flex-col gap-6">
      {openLoans.map((loan) => (
        <LoanCard key={loan.id} loan={loan} />
      ))}

      {live.map((application) => {
        const copy = applicationCopy(application);
        if (application.status === "OFFERED" && application.offers.length > 0) {
          return application.offers.map((offer) => (
            <OfferCard
              key={offer.id}
              application={application}
              offer={offer}
              onDone={onChanged}
            />
          ));
        }
        if (application.status === "ACCEPTED") return null;
        return (
          <Card key={application.id}>
            <CardHeader
              level={2}
              title={`Your application to ${application.lender}`}
              description={copy.lead}
              action={<Badge tone={copy.tone}>{copy.label}</Badge>}
            />
          </Card>
        );
      })}

      {lastNo && live.length === 0 && (
        <Callout
          tone={lastNo.status === "DECLINED" ? "danger" : "info"}
          title={`Your last application: ${applicationCopy(lastNo).label.toLowerCase()}`}
        >
          {applicationCopy(lastNo).lead}
        </Callout>
      )}

      {live.length === 0 && (
        <Start
          data={data}
          lenderId={lender?.lenderId ?? null}
          onChoose={setChosen}
          onChanged={onChanged}
        />
      )}

      {(closedLoans.length > 0 || earlier.length > 0) && (
        <Disclosure title="Earlier loans and applications">
          <div className="flex flex-col gap-4">
            {closedLoans.map((loan) => (
              <LoanCard key={loan.id} loan={loan} />
            ))}
            {earlier.map((application) => {
              const copy = applicationCopy(application);
              return (
                <div
                  key={application.id}
                  className="flex flex-wrap items-center gap-3 border-b border-line pb-3 last:border-0"
                >
                  <p className="min-w-0 flex-1 text-body-sm text-body">
                    {application.lender}: {copy.lead}
                  </p>
                  <Badge tone={copy.tone}>{copy.label}</Badge>
                </div>
              );
            })}
          </div>
        </Disclosure>
      )}
    </div>
  );
}

/**
 * The way in. Which card it is depends on one thing at a time: whether they may
 * (the API's reasons, in words), whether they have agreed to share their
 * details, and only then how much.
 */
function Start({
  data,
  lenderId,
  onChoose,
  onChanged,
}: {
  data: ApiMyLending;
  lenderId: string | null;
  onChoose: (id: string) => void;
  onChanged: () => void;
}) {
  const lender = data.lenders.find((l) => l.lenderId === lenderId);
  if (!lender) {
    return (
      <EmptyState
        title="No lender is set up yet"
        description="Your company has switched borrowing on but has not chosen a lender. Ask your HR team."
      />
    );
  }
  const { eligibility } = lender;

  return (
    <div className="flex flex-col gap-4">
      {data.lenders.length > 1 && (
        <Card>
          <CardHeader level={2} title="Who do you want to borrow from?" />
          <CardBody className="flex flex-col gap-2">
            {data.lenders.map((l) => (
              <RadioCard
                key={l.lenderId}
                name="lender"
                checked={l.lenderId === lender.lenderId}
                onChange={() => onChoose(l.lenderId)}
                label={l.name}
                description={
                  l.eligibility.eligible
                    ? "You can borrow from them."
                    : (l.eligibility.reasons[0] ?? "")
                }
              />
            ))}
          </CardBody>
        </Card>
      )}

      {!eligibility.eligible ? (
        <NotEligibleCard reasons={eligibility.reasons} />
      ) : !data.consented ? (
        <ConsentCard
          lenderNames={[lender.name]}
          limitKobo={eligibility.limit.limitKobo}
          consentVersion={data.consentVersion}
          onDone={onChanged}
        />
      ) : (
        <ApplyCard
          lenderId={lender.lenderId}
          lenderName={lender.name}
          eligibility={eligibility}
          terms={lender.terms}
          onApplied={onChanged}
        />
      )}
    </div>
  );
}
