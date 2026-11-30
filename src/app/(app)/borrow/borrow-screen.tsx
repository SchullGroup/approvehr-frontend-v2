"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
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
 * Borrow: a loan from a lender, repaid from your payslip.
 *
 * The lender decides. This screen shows what you can ask for (eligibility and
 * the limit, with the reason when there is none), takes your consent, sends the
 * application, and shows an offer only with the figures the lender's offer
 * carries. Accepting an offer is a second, separate consent: the words you agree
 * to are shown and are the ones the server records.
 */

const IN_NAIRA = (kobo: number) => nairaOf(kobo);

export function BorrowScreen() {
  const toast = useToast();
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
        description="Borrow from a lender and repay in instalments taken from your payslip."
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
                    The lender pays the money into your bank account. Repayments
                    start on your payslip once it is paid out.
                  </p>
                </Callout>
              ) : null}

              {!data.consented ? (
                <ConsentCard
                  consentVersion={data.consentVersion}
                  onDone={() => {
                    toast.push({ tone: "success", title: "Consent saved" });
                    void reload();
                  }}
                />
              ) : null}

              {data.consented ? (
                <LendersCard
                  lenders={data.lenders}
                  applications={data.applications}
                  onApplied={() => {
                    toast.push({
                      tone: "success",
                      title: "Application sent to the lender",
                    });
                    void reload();
                  }}
                />
              ) : null}

              {data.applications.length > 0 ? (
                <ApplicationsCard
                  applications={data.applications}
                  onAccepted={(text) => {
                    setAcceptedText(text);
                    void reload();
                  }}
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

function ConsentCard({
  consentVersion,
  onDone,
}: {
  consentVersion: string;
  onDone: () => void;
}) {
  const [bvn, setBvn] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    setProblem(null);
    if (!/^\d{11}$/.test(bvn)) {
      setProblem("Your BVN is eleven digits.");
      return;
    }
    setSaving(true);
    try {
      await lendingApi.consent(bvn, consentVersion);
      setBvn("");
      onDone();
    } catch (caught) {
      setProblem(
        caught instanceof ApiError ? caught.message : "Could not save consent.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader
        level={2}
        title="Before you borrow"
        description="The lender needs your BVN to check you. It is stored encrypted, and only the last four digits are ever shown again."
      />
      <CardBody>
        <div className="flex flex-col gap-4">
          <Field label="Your BVN" required error={problem ?? undefined}>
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
          <div>
            <Button
              variant="accent"
              onClick={save}
              loading={saving}
              disabled={saving}
            >
              I agree, and save my BVN
            </Button>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}

function LendersCard({
  lenders,
  applications,
  onApplied,
}: {
  lenders: ApiLenderOption[];
  applications: ApiApplication[];
  onApplied: () => void;
}) {
  if (lenders.length === 0) {
    return (
      <EmptyState
        title="No lender is set up yet"
        description="Your company has not chosen a lender yet."
      />
    );
  }
  const pending = applications.some((a) =>
    ["SUBMITTED", "IN_REVIEW", "WITH_LENDER", "OFFERED"].includes(a.status),
  );

  return (
    <Card>
      <CardHeader
        level={2}
        title="Lenders"
        description="You can ask one lender at a time. The lender decides, and may offer less than you ask."
      />
      <CardBody>
        <div className="flex flex-col gap-6">
          {lenders.map((lender) => (
            <LenderRow
              key={lender.lenderId}
              lender={lender}
              disabled={pending}
              onApplied={onApplied}
            />
          ))}
        </div>
      </CardBody>
    </Card>
  );
}

function LenderRow({
  lender,
  disabled,
  onApplied,
}: {
  lender: ApiLenderOption;
  disabled: boolean;
  onApplied: () => void;
}) {
  const { terms, eligibility } = lender;
  const [amount, setAmount] = useState("");
  const [term, setTerm] = useState(String(terms.minTermMonths));
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function apply() {
    setProblem(null);
    const naira = Number(amount);
    const kobo = Math.round(naira * 100);
    if (!Number.isFinite(naira) || naira <= 0) {
      setProblem("Enter the amount you want to borrow.");
      return;
    }
    if (kobo < terms.minAmountKobo || kobo > terms.maxAmountKobo) {
      setProblem(
        `This lender lends between ${formatNaira(terms.minAmountKobo)} and ${formatNaira(terms.maxAmountKobo)}.`,
      );
      return;
    }
    if (kobo > eligibility.limit.limitKobo) {
      setProblem(
        `Your limit with this lender is ${formatNaira(eligibility.limit.limitKobo)}.`,
      );
      return;
    }
    setSaving(true);
    try {
      await lendingApi.apply({
        lenderId: lender.lenderId,
        amountKobo: kobo,
        termMonths: Number(term),
        idempotencyKey: crypto.randomUUID(),
      });
      setAmount("");
      onApplied();
    } catch (caught) {
      setProblem(
        caught instanceof ApiError
          ? caught.message
          : "Could not send the application.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 border-b border-[var(--border)] pb-6 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">{lender.name}</h3>
        <Badge>{eligibility.eligible ? "You can apply" : "Not yet"}</Badge>
      </div>
      <p className="text-sm text-[var(--muted)]">
        Lends {formatNaira(terms.minAmountKobo)} to{" "}
        {formatNaira(terms.maxAmountKobo)} over {terms.minTermMonths} to{" "}
        {terms.maxTermMonths} months, at up to{" "}
        {(terms.maxMonthlyRateBp / 100).toFixed(2)}% a month.
      </p>

      {eligibility.eligible ? (
        <>
          <p className="text-sm">
            You can borrow up to{" "}
            <Money amount={IN_NAIRA(eligibility.limit.limitKobo)} />.
          </p>
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label="Amount you want (₦)" error={problem ?? undefined}>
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
                    {months}
                  </option>
                ))}
              </select>
            </Field>
            <Button
              variant="accent"
              onClick={apply}
              loading={saving}
              disabled={saving || disabled}
            >
              Ask for this loan
            </Button>
          </div>
          {disabled ? (
            <p className="text-sm text-[var(--muted)]">
              You have an application open with a lender. You can apply again
              once it is decided.
            </p>
          ) : null}
        </>
      ) : (
        <ul className="list-disc pl-5 text-sm text-[var(--muted)]">
          {eligibility.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ApplicationsCard({
  applications,
  onAccepted,
}: {
  applications: ApiApplication[];
  onAccepted: (text: string) => void;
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
}: {
  application: ApiApplication;
  onAccepted: (text: string) => void;
}) {
  const toast = useToast();
  const [accepting, setAccepting] = useState<string | null>(null);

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

      {application.status === "DECLINED" ? (
        <p className="text-sm text-[var(--muted)]">
          {application.declineReason ??
            "The lender did not approve this application."}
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

function formatNaira(kobo: number): string {
  return `₦${(kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function monthsText(count: number): string {
  return count === 1 ? "1 month" : `${count} months`;
}

function formatMonth(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString("en-NG", { month: "short", year: "numeric" });
}
