"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Button,
  Disclosure,
  EmptyState,
  LoadState,
  Modal,
  Money,
  SuccessMoment,
  Tabs,
  type TabItem,
} from "@/components/ui";
import { LedgerHead, LedgerSection, StatusLine } from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApplyDialog } from "@/components/lending/apply-dialog";
import { ClearanceLetterDialog } from "@/components/lending/clearance-letter-dialog";
import { EarlyRepayDialog } from "@/components/lending/early-repay-dialog";
import { HistoryList } from "@/components/lending/history-list";
import { AcceptOfferDialog, OfferCard } from "@/components/lending/offer-card";
import { PartnersView } from "@/components/lending/partners-view";
import {
  InstalmentTimeline,
  RepaymentView,
  nextInstalment,
} from "@/components/lending/repayment-view";
import { WithdrawDialog } from "@/components/lending/withdraw-dialog";
import {
  lendingApi,
  nairaOf,
  type ApiLoan,
  type ApiMyLending,
} from "@/lib/api/lending";
import {
  applyableLenders,
  borrowStage,
  canStartApplication,
  type BorrowStage,
} from "@/lib/lending/stage";
import {
  applicationWord,
  dateText,
  monthText,
  monthsText,
  nairaText,
  stateWord,
} from "@/lib/lending/words";
import { useCan } from "@/lib/permissions";
import { CompanyLendingPanel } from "./company-lending-panel";
import { RemittancesCard } from "./remittances-card";

/**
 * Borrow: loans from lending partners, repaid from your payslip.
 *
 * The page is organised by where the person is, not by what the API holds. `borrowStage` reads
 * the loan state; the next-step card says the one thing to do (apply, accept, or nothing); the
 * tab "Your loan" is that stage's body. Partners and History are one click away, and Company
 * (the partner switches and the money owed to lenders) is only there for people who run it.
 */

type TabId = "loan" | "partners" | "history" | "company";

export function BorrowScreen() {
  const canManage = useCan("MANAGE_LENDING");
  const canRun = useCan("RUN_PAYROLL");
  const canApprove = useCan("APPROVE_PAYROLL");
  const showCompany = canManage || canRun || canApprove;

  const [data, setData] = useState<ApiMyLending | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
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
      <PageHeader title="Borrow" />
      <PageBody>
        <LoadState
          loading={loading && !data}
          error={error}
          subject="your lending"
          onRetry={reload}
          hasData={data !== null}
        >
          {data ? (
            <Body data={data} showCompany={showCompany} reload={reload} />
          ) : null}
        </LoadState>
      </PageBody>
    </>
  );
}

function Body({
  data,
  showCompany,
  reload,
}: {
  data: ApiMyLending;
  showCompany: boolean;
  reload: () => void;
}) {
  const stage = borrowStage(data);
  const [tab, setTab] = useState<TabId>("loan");
  const [applyOpen, setApplyOpen] = useState(false);
  const [applyLender, setApplyLender] = useState<string | undefined>();
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [earlyOpen, setEarlyOpen] = useState(false);
  const [letterOpen, setLetterOpen] = useState(false);
  const [agreedText, setAgreedText] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<{
    lender: string;
    kobo: number;
  } | null>(null);

  const lenders = applyableLenders(data);
  const canApply = canStartApplication(stage);
  const hasHistory = data.applications.length > 0 || data.loans.length > 0;

  /* While something is open the lenders are a tab of their own; otherwise they are
     already the page. */
  const openNow =
    stage.kind === "waiting" ||
    stage.kind === "offer" ||
    stage.kind === "payout" ||
    stage.kind === "repaying" ||
    stage.kind === "arrears";
  const items: TabItem[] = [
    { id: "loan", label: "Your loan" },
    ...(data.available && openNow && data.lenders.length > 0
      ? [{ id: "partners", label: "Partners" }]
      : []),
    ...(hasHistory ? [{ id: "history", label: "History" }] : []),
    ...(showCompany ? [{ id: "company", label: "Company" }] : []),
  ];
  const shown: TabId = items.some((i) => i.id === tab) ? tab : "loan";

  function startApply(lenderId?: string) {
    setApplyLender(lenderId);
    setApplyOpen(true);
  }

  const head = headOf(stage, {
    apply: () => startApply(),
    accept: () => setAcceptOpen(true),
    withdraw: () => setWithdrawOpen(true),
    letter: () => setLetterOpen(true),
    refresh: reload,
    askEarly: () => setEarlyOpen(true),
    maxKobo: Math.max(
      0,
      ...lenders.map((l) =>
        Math.min(l.eligibility.limit.limitKobo, l.terms.maxAmountKobo),
      ),
    ),
  });

  const body = (
    <div className="flex flex-col gap-8 pt-4">
      {head}
      <StageBody
        stage={stage}
        data={data}
        agreedText={agreedText}
        canApply={canApply}
        onApply={startApply}
      />
    </div>
  );

  return (
    <>
      {items.length > 1 ? (
        <Tabs
          items={items}
          value={shown}
          onChange={(id) => setTab(id as TabId)}
        >
          {shown === "loan" ? body : null}
          {shown === "partners" ? (
            <div className="pt-4">
              <PartnersView
                lenders={data.lenders}
                canApply={canApply}
                onApply={startApply}
              />
            </div>
          ) : null}
          {shown === "history" ? (
            <div className="pt-4">
              <HistoryList
                applications={data.applications}
                loans={data.loans}
              />
            </div>
          ) : null}
          {shown === "company" ? (
            <div className="flex flex-col gap-12 pt-4">
              <CompanyLendingPanel />
              <RemittancesCard />
            </div>
          ) : null}
        </Tabs>
      ) : (
        body
      )}

      <ApplyDialog
        open={applyOpen}
        onClose={() => setApplyOpen(false)}
        lenders={lenders}
        lenderId={applyLender}
        consented={data.consented}
        consentVersion={data.consentVersion}
        onSent={() => {
          setTab("loan");
          reload();
        }}
      />

      {stage.kind === "waiting" || stage.kind === "offer" ? (
        <WithdrawDialog
          open={withdrawOpen}
          onClose={() => setWithdrawOpen(false)}
          application={stage.application}
          onWithdrawn={() => {
            setTab("loan");
            reload();
          }}
        />
      ) : null}

      {stage.kind === "repaying" || stage.kind === "arrears" ? (
        <EarlyRepayDialog
          open={earlyOpen}
          onClose={() => setEarlyOpen(false)}
          loan={stage.loan}
          onAsked={reload}
        />
      ) : null}

      {stage.kind === "settled" ? (
        <ClearanceLetterDialog
          open={letterOpen}
          onClose={() => setLetterOpen(false)}
          loanId={stage.loan.id}
        />
      ) : null}

      {stage.kind === "offer" ? (
        <AcceptOfferDialog
          open={acceptOpen}
          onClose={() => setAcceptOpen(false)}
          offer={stage.offer}
          lender={stage.application.lender}
          onAccepted={(text) => {
            setAgreedText(text);
            setAccepted({
              lender: stage.application.lender,
              kobo: stage.offer.netPayoutKobo,
            });
            setTab("loan");
            reload();
          }}
        />
      ) : null}

      {accepted && (
        <Modal
          open
          onClose={() => setAccepted(null)}
          title="Loan accepted"
          size="md"
          footer={
            <Button variant="accent" onClick={() => setAccepted(null)}>
              Done
            </Button>
          }
        >
          <SuccessMoment
            align="center"
            title={`${nairaText(accepted.kobo)} is on its way`}
            lead={`${accepted.lender} pays it to your bank account. Repayments come off your payslip from the month after.`}
          />
        </Modal>
      )}
    </>
  );
}

type HeadHandlers = {
  apply: () => void;
  accept: () => void;
  withdraw: () => void;
  letter: () => void;
  refresh: () => void;
  askEarly: () => void;
  maxKobo: number;
};

/** A naira figure at the size a page opens on. */
function Figure({ kobo }: { kobo: number }) {
  return <Money amount={nairaOf(kobo)} decimals quietKobo size="figure" />;
}

/** The figure this person came for, where it stands, and the one button if there is one. */
function headOf(stage: BorrowStage, on: HeadHandlers): React.ReactNode {
  switch (stage.kind) {
    case "ready":
      return (
        <LedgerHead
          title={
            on.maxKobo > 0 ? "You can borrow up to" : "You can apply for a loan"
          }
          figure={on.maxKobo > 0 ? <Figure kobo={on.maxKobo} /> : undefined}
          action={
            <Button variant="accent" onClick={on.apply}>
              Apply
            </Button>
          }
        />
      );
    case "waiting": {
      const { application } = stage;
      return (
        <LedgerHead
          title="You asked for"
          figure={<Figure kobo={application.requestedAmountKobo} />}
          subline={
            <>
              <StatusLine tone="moving" strong>
                {applicationWord(application.status, application.lender)}
              </StatusLine>
              <span>
                {monthsText(application.termMonths)}, sent{" "}
                {dateText(application.appliedAt)}
              </span>
            </>
          }
          action={
            <>
              {application.canWithdraw && (
                <Button variant="outline" onClick={on.withdraw}>
                  Withdraw
                </Button>
              )}
              <Button variant="outline" onClick={on.refresh}>
                Check again
              </Button>
            </>
          }
        />
      );
    }
    case "offer":
      return (
        <LedgerHead
          title="You receive"
          figure={<Figure kobo={stage.offer.netPayoutKobo} />}
          subline={
            <>
              <StatusLine tone="waiting" strong>
                Offer from {stage.application.lender}
              </StatusLine>
              {stage.offer.expiresAt && (
                <span>Open until {dateText(stage.offer.expiresAt)}</span>
              )}
            </>
          }
          action={
            <>
              {stage.application.canWithdraw && (
                <Button variant="outline" onClick={on.withdraw}>
                  Withdraw
                </Button>
              )}
              <Button variant="accent" onClick={on.accept}>
                Accept this loan
              </Button>
            </>
          }
        />
      );
    case "payout": {
      const first = nextInstalment(stage.loan);
      return (
        <LedgerHead
          title="You receive"
          figure={<Figure kobo={stage.loan.netPayoutKobo} />}
          subline={
            <>
              <StatusLine tone="moving" strong>
                Waiting for {stage.loan.lender} to pay you
              </StatusLine>
              {first && (
                <span>
                  First repayment {monthText(first.dueDate)},{" "}
                  {nairaText(first.amountKobo)}
                </span>
              )}
            </>
          }
        />
      );
    }
    case "repaying":
    case "arrears": {
      const { loan } = stage;
      const behind = stage.kind === "arrears";
      const next = nextInstalment(loan);
      const asked = loan.earlyRepayRequest;
      return (
        <LedgerHead
          title="Left to repay"
          figure={<Figure kobo={loan.outstandingKobo} />}
          subline={
            <>
              <StatusLine tone={behind ? "waiting" : "moving"} strong>
                {behind
                  ? "You are behind on your repayments"
                  : `Repaying ${loan.lender}`}
              </StatusLine>
              {behind ? (
                <span>
                  Talk to HR or {loan.lender} about the missed instalment.
                </span>
              ) : (
                next && (
                  <span>
                    Next: {monthText(next.dueDate)},{" "}
                    {nairaText(next.amountKobo)}
                  </span>
                )
              )}
              {asked?.status === "OPEN" && (
                <span>Early repayment asked on {dateText(asked.askedAt)}</span>
              )}
            </>
          }
          /* `null` is "has not asked"; `undefined` is an API that predates the request, so
             nothing is offered that it could not take. */
          action={
            asked === null ? (
              <Button variant="outline" onClick={on.askEarly}>
                Ask to repay early
              </Button>
            ) : undefined
          }
        />
      );
    }
    case "settled":
      return (
        <LedgerHead
          title={`Your loan from ${stage.loan.lender}`}
          figure={<Figure kobo={stage.loan.principalKobo} />}
          subline={
            <StatusLine tone="good" strong>
              {stage.loan.closedAt
                ? `Repaid ${dateText(stage.loan.closedAt)}`
                : "Repaid"}
            </StatusLine>
          }
          action={
            <>
              <Button variant="outline" onClick={on.letter}>
                Clearance letter
              </Button>
              {stage.canApply && (
                <Button variant="accent" onClick={on.apply}>
                  Apply again
                </Button>
              )}
            </>
          }
        />
      );
    case "closed": {
      const { application, loan } = stage;
      const ended =
        application?.status === "EXPIRED" && application.offerExpiresAt
          ? `Ended ${dateText(application.offerExpiresAt)}`
          : null;
      const detail = application?.declineReason ?? ended;
      const kobo = loan?.principalKobo ?? application?.requestedAmountKobo;
      return (
        <LedgerHead
          title={
            loan
              ? `Your loan from ${loan.lender}`
              : `You asked ${application?.lender ?? "for a loan"}`
          }
          figure={kobo === undefined ? undefined : <Figure kobo={kobo} />}
          subline={
            <>
              <StatusLine tone="quiet" strong>
                {stateWord(application, loan)}
              </StatusLine>
              {detail && <span>{detail}</span>}
            </>
          }
          action={
            stage.canApply ? (
              <Button variant="accent" onClick={on.apply}>
                Apply again
              </Button>
            ) : undefined
          }
        />
      );
    }
    default:
      return null;
  }
}

function StageBody({
  stage,
  data,
  agreedText,
  canApply,
  onApply,
}: {
  stage: BorrowStage;
  data: ApiMyLending;
  agreedText: string | null;
  canApply: boolean;
  onApply: (lenderId: string) => void;
}) {
  const applicationOf = (id: string) =>
    data.applications.find((a) => a.id === id) ?? null;

  switch (stage.kind) {
    case "off":
      return (
        <EmptyState plain title="Lender loans are not on for your company" />
      );
    case "no_partner":
      return <EmptyState plain title="No lending partner is open to you yet" />;
    case "not_eligible":
    case "ready":
    case "settled":
    case "closed":
      return (
        <PartnersView
          lenders={data.lenders}
          canApply={canApply}
          onApply={onApply}
        />
      );
    case "waiting":
      return null;
    case "offer":
      return (
        <OfferCard offer={stage.offer} lender={stage.application.lender} />
      );
    case "payout":
      return (
        <div className="flex flex-col gap-8">
          <LedgerSection title="Month by month">
            <InstalmentTimeline loan={stage.loan} wide />
          </LedgerSection>
          <Accepted loan={stage.loan} justNow={agreedText} />
        </div>
      );
    case "repaying":
    case "arrears":
      return (
        <div>
          <RepaymentView
            loan={stage.loan}
            application={applicationOf(stage.loan.applicationId)}
          />
          <Accepted loan={stage.loan} justNow={agreedText} />
        </div>
      );
  }
}

/**
 * The words she agreed to, from the API. Open straight after accepting, so she reads what she
 * just agreed to; after that they are on the loan itself and sit behind a click.
 */
function Accepted({
  loan,
  justNow,
}: {
  loan: ApiLoan;
  justNow: string | null;
}) {
  const text = justNow ?? loan.consentText ?? null;
  if (!text) return null;
  return (
    <Disclosure
      title={
        loan.acceptedAt
          ? `Loan accepted ${dateText(loan.acceptedAt)}`
          : "Loan accepted"
      }
      level={3}
      dense
      defaultOpen={justNow !== null}
    >
      <p className="text-body-sm text-body">{text}</p>
    </Disclosure>
  );
}
