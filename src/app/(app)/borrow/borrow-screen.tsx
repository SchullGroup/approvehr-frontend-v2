"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Disclosure,
  EmptyState,
  LoadState,
  NextStep,
  Tabs,
  type TabItem,
} from "@/components/ui";
import type { StepAction } from "@/components/ui/next-step";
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
} from "@/components/lending/repayment-view";
import { WithdrawDialog } from "@/components/lending/withdraw-dialog";
import { lendingApi, type ApiLoan, type ApiMyLending } from "@/lib/api/lending";
import {
  applyableLenders,
  borrowStage,
  canStartApplication,
  type BorrowStage,
} from "@/lib/lending/stage";
import {
  applicationWord,
  dateText,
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

  const lenders = applyableLenders(data);
  const canApply = canStartApplication(stage);
  const hasHistory = data.applications.length > 0 || data.loans.length > 0;

  const items: TabItem[] = [
    { id: "loan", label: "Your loan" },
    ...(data.available ? [{ id: "partners", label: "Partners" }] : []),
    ...(data.available || hasHistory
      ? [{ id: "history", label: "History" }]
      : []),
    ...(showCompany ? [{ id: "company", label: "Company" }] : []),
  ];
  const shown: TabId = items.some((i) => i.id === tab) ? tab : "loan";

  function startApply(lenderId?: string) {
    setApplyLender(lenderId);
    setApplyOpen(true);
  }

  const step = nextStep(stage, {
    apply: () => startApply(),
    accept: () => setAcceptOpen(true),
    withdraw: () => setWithdrawOpen(true),
    letter: () => setLetterOpen(true),
    refresh: reload,
    maxKobo: Math.max(
      0,
      ...lenders.map((l) =>
        Math.min(l.eligibility.limit.limitKobo, l.terms.maxAmountKobo),
      ),
    ),
  });

  const body = (
    <div className="flex flex-col gap-5">
      {step ? <NextStep {...step} /> : null}
      <StageBody
        stage={stage}
        data={data}
        agreedText={agreedText}
        canApply={canApply}
        onApply={startApply}
        onAskEarly={() => setEarlyOpen(true)}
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
            <PartnersView
              lenders={data.lenders}
              canApply={canApply}
              onApply={startApply}
            />
          ) : null}
          {shown === "history" ? (
            <HistoryList applications={data.applications} loans={data.loans} />
          ) : null}
          {shown === "company" ? (
            <div className="flex flex-col gap-6">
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
            setTab("loan");
            reload();
          }}
        />
      ) : null}
    </>
  );
}

type StepHandlers = {
  apply: () => void;
  accept: () => void;
  withdraw: () => void;
  letter: () => void;
  refresh: () => void;
  maxKobo: number;
};

/** The one card at the top: what to do, in a few words, and the one button if there is one. */
function nextStep(
  stage: BorrowStage,
  on: StepHandlers,
): {
  title: string;
  detail?: string;
  action?: StepAction;
  later?: StepAction;
  also?: StepAction;
} | null {
  switch (stage.kind) {
    case "ready":
      return {
        title:
          on.maxKobo > 0
            ? `You can borrow up to ${nairaText(on.maxKobo)}`
            : "You can apply for a loan",
        action: { label: "Apply", onClick: on.apply },
      };
    case "waiting":
      return {
        title: applicationWord(
          stage.application.status,
          stage.application.lender,
        ),
        later: { label: "Check again", onClick: on.refresh },
        ...(stage.application.canWithdraw
          ? { also: { label: "Withdraw", onClick: on.withdraw } }
          : {}),
      };
    case "offer":
      return {
        title: `${stage.application.lender} has made you an offer`,
        ...(stage.offer.expiresAt
          ? { detail: `Open until ${dateText(stage.offer.expiresAt)}` }
          : {}),
        ...(stage.application.canWithdraw
          ? { also: { label: "Withdraw", onClick: on.withdraw } }
          : {}),
        action: { label: "Accept this loan", onClick: on.accept },
      };
    case "payout":
      return { title: `Waiting for ${stage.loan.lender} to pay you` };
    case "arrears":
      return {
        title: "You are behind on your repayments",
        detail: `Talk to HR or ${stage.loan.lender} about the missed instalment.`,
      };
    case "settled":
      return {
        title: stage.loan.closedAt
          ? `Repaid ${dateText(stage.loan.closedAt)}`
          : "Repaid",
        also: { label: "Clearance letter", onClick: on.letter },
        ...(stage.canApply
          ? { action: { label: "Apply again", onClick: on.apply } }
          : {}),
      };
    case "closed": {
      const lender = stage.application?.lender ?? stage.loan?.lender ?? "";
      const reason = stage.application?.declineReason ?? null;
      const ended =
        stage.application?.status === "EXPIRED" &&
        stage.application.offerExpiresAt
          ? `Ended ${dateText(stage.application.offerExpiresAt)}`
          : null;
      const detail = reason ?? ended;
      return {
        title: `${lender}: ${stateWord(stage.application, stage.loan)}`,
        ...(detail ? { detail } : {}),
        ...(stage.canApply
          ? { action: { label: "Apply again", onClick: on.apply } }
          : {}),
      };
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
  onAskEarly,
}: {
  stage: BorrowStage;
  data: ApiMyLending;
  agreedText: string | null;
  canApply: boolean;
  onApply: (lenderId: string) => void;
  onAskEarly: () => void;
}) {
  const applicationOf = (id: string) =>
    data.applications.find((a) => a.id === id) ?? null;

  switch (stage.kind) {
    case "off":
      return (
        <EmptyState
          plain
          title="Lender loans are not on for your company"
          description="Your company has not switched lender loans on. Ask HR if you think it should."
        />
      );
    case "no_partner":
      return (
        <EmptyState
          plain
          title="No lending partner is open to you yet"
          description="When your company makes a partner available, it appears here with its terms."
        />
      );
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
    case "waiting": {
      const { application } = stage;
      return (
        <p className="text-body-sm text-ink">
          {nairaText(application.requestedAmountKobo)} over{" "}
          {monthsText(application.termMonths)}, sent{" "}
          {dateText(application.appliedAt)}.
        </p>
      );
    }
    case "offer":
      return (
        <OfferCard offer={stage.offer} lender={stage.application.lender} />
      );
    case "payout":
      return (
        <div className="flex flex-col gap-5">
          <Accepted loan={stage.loan} justNow={agreedText} />
          <InstalmentTimeline loan={stage.loan} />
        </div>
      );
    case "repaying":
    case "arrears":
      return (
        <div className="flex flex-col gap-5">
          <Accepted loan={stage.loan} justNow={agreedText} />
          <RepaymentView
            loan={stage.loan}
            application={applicationOf(stage.loan.applicationId)}
            onAskEarly={onAskEarly}
          />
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
