"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  EmptyState,
  Field,
  Input,
  LoadState,
  Money,
  useToast,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import {
  APPLICATION_LABELS,
  LOAN_LABELS,
  aprPercent,
  lendingApi,
  nairaOf,
  type ApiApplication,
  type ApiLenderOption,
  type ApiLoan,
  type ApiMyLending,
  type ApiOffer,
} from "@/lib/api/lending";
import { CompanyLendingPanel } from "./company-lending-panel";
import { RemittancesCard } from "./remittances-card";

/**
 * Borrow: loans from lending partners, repaid from your payslip.
 *
 * The page opens on the partners your company has made available. Each one shows its
 * terms and what you agree to, before you give any details. Applying sends your
 * application to that partner for an eligibility check, and the answer comes back
 * here: an offer with its figures, or the reason it was not approved. The partner
 * decides; the offer's own figures are the ones that apply, and accepting an offer is
 * a separate step with its own consent.
 */

const IN_NAIRA = (kobo: number) => nairaOf(kobo);
const PENDING: ApiApplication["status"][] = [
  "SUBMITTED",
  "IN_REVIEW",
  "WITH_LENDER",
];

export function BorrowScreen() {
  const [data, setData] = useState<ApiMyLending | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [acceptedText, setAcceptedText] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let current = true;
    lendingApi
      .me()
      .then((next) => {
        if (!current) return;
        setData(next);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (current) setError(caught);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [version]);

  return (
    <>
      <PageHeader
        title="Borrow"
        description="Borrow from a partner and repay in instalments taken from your payslip."
      />
      <PageBody>
        <LoadState
          loading={loading && !data}
          error={error}
          subject="your lending"
          onRetry={reload}
          hasData={data !== null}
        >
          {data && !data.available ? (
            <EmptyState
              title="Lender loans are not on for your company"
              description="Your company has not switched lender loans on. Ask HR if you think it should."
            />
          ) : null}

          {data?.available ? (
            <div className="flex flex-col gap-6">
              {acceptedText ? (
                <Callout tone="success" title="Loan accepted">
                  <p>{acceptedText}</p>
                  <p className="mt-2">
                    The partner pays the money into your bank account.
                    Repayments start on your payslip once it is paid out.
                  </p>
                </Callout>
              ) : null}

              <PartnersCard
                lenders={data.lenders}
                applications={data.applications}
                consented={data.consented}
                consentVersion={data.consentVersion}
                onChanged={reload}
              />

              {data.applications.length > 0 ? (
                <ApplicationsCard
                  applications={data.applications}
                  onAccepted={(text) => {
                    setAcceptedText(text);
                    reload();
                  }}
                  onRefresh={reload}
                />
              ) : null}

              {data.loans.length > 0 ? <LoansCard loans={data.loans} /> : null}

              <RemittancesCard />
              <CompanyLendingPanel />
            </div>
          ) : null}
        </LoadState>
      </PageBody>
    </>
  );
}

function PartnersCard({
  lenders,
  applications,
  consented,
  consentVersion,
  onChanged,
}: {
  lenders: ApiLenderOption[];
  applications: ApiApplication[];
  consented: boolean;
  consentVersion: string;
  onChanged: () => void;
}) {
  if (lenders.length === 0) {
    return (
      <EmptyState
        title="No lending partner is open to you yet"
        description="When your company makes a partner available, it appears here with its terms."
      />
    );
  }
  const anyPending = applications.some(
    (a) => PENDING.includes(a.status) || a.status === "OFFERED",
  );

  return (
    <Card>
      <CardHeader
        level={2}
        title="Lending partners"
        description="Read a partner's terms before you apply. You can apply to one at a time."
      />
      <CardBody>
        <ul className="flex flex-col gap-6">
          {lenders.map((lender) => (
            <PartnerCard
              key={lender.lenderId}
              lender={lender}
              blocked={anyPending}
              consented={consented}
              consentVersion={consentVersion}
              onChanged={onChanged}
            />
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}

function PartnerCard({
  lender,
  blocked,
  consented,
  consentVersion,
  onChanged,
}: {
  lender: ApiLenderOption;
  blocked: boolean;
  consented: boolean;
  consentVersion: string;
  onChanged: () => void;
}) {
  const { terms, eligibility } = lender;
  const [open, setOpen] = useState(false);

  return (
    <li className="flex flex-col gap-3 border-b border-[var(--border)] pb-6 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">{lender.name}</h3>
        <Badge>{eligibility.eligible ? "You can apply" : "Not yet"}</Badge>
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-[var(--muted)]">You can borrow</dt>
          <dd>
            {formatNaira(terms.minAmountKobo)} to{" "}
            {formatNaira(terms.maxAmountKobo)}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Repay over</dt>
          <dd>
            {terms.minTermMonths} to {terms.maxTermMonths} months
          </dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Interest, at most</dt>
          <dd>{(terms.maxMonthlyRateBp / 100).toFixed(2)}% a month</dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Loan fee, at most</dt>
          <dd>{(terms.maxLoanFeeBp / 100).toFixed(2)}%</dd>
        </div>
      </dl>

      <details className="text-sm">
        <summary className="cursor-pointer">
          Terms and what you agree to
        </summary>
        <div className="mt-2 flex flex-col gap-2 text-[var(--muted)]">
          <p>
            If you accept an offer from {lender.name}, you agree to repay the
            amount and fee in monthly instalments. Each instalment is taken from
            your payslip and sent to {lender.name}.
          </p>
          <p>
            The figures on the offer are the ones that apply: the interest rate,
            the yearly rate (APR), the fee and the schedule. The rates above are
            the most {lender.name} may offer.
          </p>
          <p>
            {lender.name} decides whether to lend and how much. It may offer
            less than you ask.
          </p>
        </div>
      </details>

      {!eligibility.eligible ? (
        <ul className="list-disc pl-5 text-sm text-[var(--muted)]">
          {eligibility.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : null}

      {eligibility.eligible && !open ? (
        <div>
          <Button
            variant="accent"
            onClick={() => setOpen(true)}
            disabled={blocked}
          >
            Apply with {lender.name}
          </Button>
          {blocked ? (
            <p className="mt-2 text-sm text-[var(--muted)]">
              You have an application open. You can apply again once it is
              decided.
            </p>
          ) : null}
        </div>
      ) : null}

      {eligibility.eligible && open ? (
        <ApplyForm
          lender={lender}
          consented={consented}
          consentVersion={consentVersion}
          onCancel={() => setOpen(false)}
          onSent={() => {
            setOpen(false);
            onChanged();
          }}
        />
      ) : null}
    </li>
  );
}

function ApplyForm({
  lender,
  consented,
  consentVersion,
  onCancel,
  onSent,
}: {
  lender: ApiLenderOption;
  consented: boolean;
  consentVersion: string;
  onCancel: () => void;
  onSent: () => void;
}) {
  const toast = useToast();
  const { terms, eligibility } = lender;
  const [agreed, setAgreed] = useState(false);
  const [bvn, setBvn] = useState("");
  const [amount, setAmount] = useState("");
  const [term, setTerm] = useState(String(terms.minTermMonths));
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function send() {
    setProblem(null);
    const naira = Number(amount);
    const kobo = Math.round(naira * 100);
    if (!agreed) {
      setProblem(
        `Read the terms and tick that you agree to send your details to ${lender.name}.`,
      );
      return;
    }
    if (!Number.isFinite(naira) || naira <= 0) {
      setProblem("Enter the amount you want to borrow.");
      return;
    }
    if (kobo < terms.minAmountKobo || kobo > terms.maxAmountKobo) {
      setProblem(
        `${lender.name} lends between ${formatNaira(terms.minAmountKobo)} and ${formatNaira(terms.maxAmountKobo)}.`,
      );
      return;
    }
    if (kobo > eligibility.limit.limitKobo) {
      setProblem(
        `Your limit with ${lender.name} is ${formatNaira(eligibility.limit.limitKobo)}.`,
      );
      return;
    }
    if (!consented && !/^\d{11}$/.test(bvn)) {
      setProblem("Your BVN is eleven digits.");
      return;
    }
    setSaving(true);
    try {
      if (!consented) {
        await lendingApi.consent(bvn, consentVersion);
      }
      await lendingApi.apply({
        lenderId: lender.lenderId,
        amountKobo: kobo,
        termMonths: Number(term),
        idempotencyKey: crypto.randomUUID(),
      });
      toast.push({
        tone: "success",
        title: `Sent to ${lender.name} for an eligibility check`,
      });
      onSent();
    } catch (caught) {
      setProblem(
        caught instanceof ApiError
          ? caught.message
          : "Could not send your application.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-[var(--border)] p-4">
      <p className="text-sm">
        You can borrow up to{" "}
        <Money amount={IN_NAIRA(eligibility.limit.limitKobo)} /> from{" "}
        {lender.name}.
      </p>
      <Checkbox
        label={`I have read these terms and agree to send my details to ${lender.name} for an eligibility check.`}
        checked={agreed}
        onChange={(event) => setAgreed(event.target.checked)}
      />
      {!consented ? (
        <Field
          label="Your BVN"
          required
          help="Stored encrypted. Only the last four digits are shown again."
        >
          <Input
            inputMode="numeric"
            autoComplete="off"
            maxLength={11}
            value={bvn}
            onChange={(event) => setBvn(event.target.value.replace(/\D/g, ""))}
          />
        </Field>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr] sm:items-end">
        <Field label="Amount you want (₦)">
          <Input
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </Field>
        <Field label="Months to repay">
          <select
            className="h-10 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
          >
            {Array.from(
              { length: terms.maxTermMonths - terms.minTermMonths + 1 },
              (_, i) => terms.minTermMonths + i,
            ).map((months) => (
              <option key={months} value={months}>
                {monthsText(months)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {problem ? (
        <Callout tone="danger" title="Not sent">
          {problem}
        </Callout>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button
          variant="accent"
          onClick={send}
          loading={saving}
          disabled={saving}
        >
          Send to {lender.name}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function ApplicationsCard({
  applications,
  onAccepted,
  onRefresh,
}: {
  applications: ApiApplication[];
  onAccepted: (text: string) => void;
  onRefresh: () => void;
}) {
  return (
    <Card>
      <CardHeader level={2} title="Your applications" />
      <CardBody>
        <div className="flex flex-col gap-6">
          {applications.map((application) => (
            <ApplicationRow
              key={application.id}
              application={application}
              onAccepted={onAccepted}
              onRefresh={onRefresh}
            />
          ))}
        </div>
      </CardBody>
    </Card>
  );
}

function ApplicationRow({
  application,
  onAccepted,
  onRefresh,
}: {
  application: ApiApplication;
  onAccepted: (text: string) => void;
  onRefresh: () => void;
}) {
  const toast = useToast();
  const [accepting, setAccepting] = useState<string | null>(null);
  const waiting = PENDING.includes(application.status);

  async function accept(offer: ApiOffer) {
    setAccepting(offer.id);
    try {
      const result = await lendingApi.acceptOffer(offer.id);
      onAccepted(result.consentText);
    } catch (caught) {
      toast.push({
        tone: "danger",
        title:
          caught instanceof ApiError
            ? caught.message
            : "Could not accept the offer.",
      });
    } finally {
      setAccepting(null);
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">
          {application.lender}: {formatNaira(application.requestedAmountKobo)}{" "}
          over {monthsText(application.termMonths)}
        </h3>
        <Badge>{APPLICATION_LABELS[application.status]}</Badge>
      </div>

      {waiting ? (
        <div className="flex flex-wrap items-center gap-3 text-sm text-[var(--muted)]">
          <span>
            Checking with {application.lender}. Its answer will show here when
            it arrives.
          </span>
          <Button size="sm" variant="secondary" onClick={onRefresh}>
            Check again
          </Button>
        </div>
      ) : null}

      {application.status === "DECLINED" ? (
        <p className="text-sm text-[var(--muted)]">
          {application.declineReason ??
            `${application.lender} did not approve this application.`}
        </p>
      ) : null}

      {application.status === "OFFERED"
        ? application.offers.map((offer) => (
            <OfferCard
              key={offer.id}
              offer={offer}
              lender={application.lender}
              busy={accepting === offer.id}
              onAccept={() => accept(offer)}
            />
          ))
        : null}
    </section>
  );
}

function OfferCard({
  offer,
  lender,
  busy,
  onAccept,
}: {
  offer: ApiOffer;
  lender: string;
  busy: boolean;
  onAccept: () => void;
}) {
  return (
    <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-4">
      <p className="text-sm">
        {lender} offers <Money amount={IN_NAIRA(offer.principalKobo)} /> over{" "}
        {monthsText(offer.termMonths)}.
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        <Fact label="You receive" kobo={offer.netPayoutKobo} />
        <Fact label="Loan fee" kobo={offer.loanFeeKobo} />
        <Fact label="You repay in total" kobo={offer.totalRepayableKobo} />
        <div>
          <dt className="text-[var(--muted)]">Interest rate a month</dt>
          <dd>{(offer.monthlyRateBp / 100).toFixed(2)}%</dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Yearly rate (APR)</dt>
          <dd>{aprPercent(offer.apr)}</dd>
        </div>
      </dl>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer">Your repayment schedule</summary>
        <ul className="mt-2 flex flex-col gap-1">
          {offer.schedule.map((slot) => (
            <li key={slot.sequence}>
              Instalment {slot.sequence}:{" "}
              <Money amount={IN_NAIRA(slot.amountKobo)} />
            </li>
          ))}
        </ul>
      </details>

      <div className="mt-4">
        <Button
          variant="accent"
          onClick={onAccept}
          loading={busy}
          disabled={busy}
        >
          Accept this loan
        </Button>
      </div>
    </div>
  );
}

function Fact({ label, kobo }: { label: string; kobo: number }) {
  return (
    <div>
      <dt className="text-[var(--muted)]">{label}</dt>
      <dd>
        <Money amount={IN_NAIRA(kobo)} />
      </dd>
    </div>
  );
}

function LoansCard({ loans }: { loans: ApiLoan[] }) {
  return (
    <Card>
      <CardHeader level={2} title="Your loans" />
      <CardBody>
        <div className="flex flex-col gap-6">
          {loans.map((loan) => (
            <section key={loan.id} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold">
                  {loan.lender}: {formatNaira(loan.principalKobo)}
                </h3>
                <Badge>{LOAN_LABELS[loan.status]}</Badge>
              </div>
              <p className="text-sm text-[var(--muted)]">
                Still to repay:{" "}
                <Money amount={IN_NAIRA(loan.outstandingKobo)} />
              </p>
              <ul className="flex flex-col gap-1 text-sm">
                {loan.instalments.map((instalment) => (
                  <li key={instalment.sequence}>
                    {formatMonth(instalment.dueDate)}:{" "}
                    <Money amount={IN_NAIRA(instalment.amountKobo)} />
                    {" · "}
                    {instalment.status === "DEDUCTED" ||
                    instalment.status === "REMITTED"
                      ? "taken from your payslip"
                      : instalment.status === "WAIVED"
                        ? "waived"
                        : "to come"}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </CardBody>
    </Card>
  );
}

function monthsText(count: number): string {
  return count === 1 ? "1 month" : `${count} months`;
}

function formatNaira(kobo: number): string {
  return `₦${(kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function formatMonth(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString("en-NG", { month: "short", year: "numeric" });
}
