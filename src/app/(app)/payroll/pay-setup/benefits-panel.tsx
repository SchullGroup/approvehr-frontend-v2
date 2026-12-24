"use client";

import { useState } from "react";
import { Building2, Plus, Power, PowerOff, UserPlus } from "lucide-react";
import {
  ApprovalMark,
  Button,
  Card,
  CardBody,
  ConfirmDialog,
  DescriptionList,
  Drawer,
  EmptyState,
  LEDGER_TABLE,
  LedgerSection,
  LoadState,
  Money,
  RowActions,
  SegmentedControl,
  Stat,
  StatGrid,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
  useToast,
  type RowActionItem,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { ApiError } from "@/lib/api/client";
import type { ApiBenefitEnrolment, ApiBenefitPlan } from "@/lib/api/benefits";
import { useCan } from "@/lib/permissions";
import {
  useBenefitCost,
  useBenefitEnrolments,
  useBenefitMutations,
  useBenefitNotices,
  useBenefitPlans,
} from "@/lib/store/benefits";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDay, todayIn } from "@/lib/time";
import { EnrolDialog, PlanDialog } from "./benefit-dialogs";
import { PlanProviderDialog } from "./plan-provider-dialog";

const failure = (caught: unknown) =>
  caught instanceof ApiError
    ? caught.message
    : "Something went wrong. Try again.";

const people = (count: number) =>
  `${String(count)} ${count === 1 ? "person" : "people"}`;

const amount = (kobo: number) => <Money amount={kobo / 100} decimals />;

/**
 * Benefits: what the company pays for, and who is on it.
 *
 * ## The company's share is never shown as a deduction
 *
 * Two figures, labelled apart, everywhere. `employeeMonthlyKobo` comes off
 * somebody's pay; `employerMonthlyKobo` is a cost to the company on top of it.
 * One merged "cost" would claim the premium came out of somebody's salary.
 *
 * ## Coming off before tax
 *
 * Only a narrow set of schemes may, and marking a plan so when it does not
 * qualify understates PAYE, with the shortfall landing on the employer. The
 * API's sentence is read in full beside the switch, and again on the plan.
 */
export function BenefitsPanel() {
  const [view, setView] = useState<"plans" | "people">("plans");
  const canPrice = useCan("MANAGE_PAY_STRUCTURE");
  const canEnrol = useCan("EDIT_RECORDS");
  const canSeeMoney = useCan("VIEW_SALARIES");
  const timeZone = useOrgTimezone();
  const today = todayIn(timeZone);

  const plans = useBenefitPlans(true);
  const enrolments = useBenefitEnrolments({ includeEnded: true });
  const notices = useBenefitNotices();
  const cost = useBenefitCost(today.slice(0, 7), canSeeMoney);
  const mutations = useBenefitMutations();
  const toast = useToast();

  const adding = useOpened<true>();
  const enrolling = useOpened<ApiBenefitPlan>();
  const provider = useOpened<ApiBenefitPlan>();
  const viewing = useOpened<ApiBenefitPlan>();
  const ending = useOpened<ApiBenefitEnrolment>();
  const [showEnded, setShowEnded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const reload = () => {
    plans.reload();
    enrolments.reload();
    cost.reload();
  };

  async function toggle(plan: ApiBenefitPlan) {
    try {
      await mutations.updatePlan(plan.id, { archived: !plan.archived });
      reload();
    } catch (caught) {
      toast.push({ tone: "danger", title: failure(caught) });
    }
  }

  async function end() {
    if (!ending.about) return;
    setBusy(true);
    setRefused(null);
    try {
      await mutations.endEnrolment(ending.about.id, today);
      reload();
      ending.close();
    } catch (caught) {
      setRefused(failure(caught));
    } finally {
      setBusy(false);
    }
  }

  const actionsFor = (plan: ApiBenefitPlan): RowActionItem[] => [
    {
      label: "Put somebody on",
      icon: <UserPlus aria-hidden="true" />,
      available: canEnrol && !plan.archived,
      onSelect: () => enrolling.show(plan),
    },
    {
      label: "Change provider",
      icon: <Building2 aria-hidden="true" />,
      available: canPrice,
      onSelect: () => provider.show(plan),
    },
    {
      label: plan.archived ? "Switch on" : "Switch off",
      icon: plan.archived ? (
        <Power aria-hidden="true" />
      ) : (
        <PowerOff aria-hidden="true" />
      ),
      available: canPrice,
      onSelect: () => void toggle(plan),
    },
  ];
  const endCover = (row: ApiBenefitEnrolment) => {
    setRefused(null);
    ending.show(row);
  };

  const list = plans.data ?? [];
  const covered = enrolments.data ?? [];
  const ended = covered.filter((row) => !row.active);
  const viewed = viewing.about
    ? (list.find((plan) => plan.id === viewing.about?.id) ?? viewing.about)
    : null;

  return (
    <>
      {!plans.available ? (
        <p className="text-body-sm text-muted">{plans.refusal}</p>
      ) : (
        <LoadState
          loading={plans.loading || (!plans.data && !plans.error)}
          error={plans.error}
          subject="the benefits"
          onRetry={plans.reload}
          skeleton="table"
          hasData={list.length > 0}
        >
          {list.length === 0 ? (
            <EmptyState
              art={<ApprovalMark state="resting" size={104} />}
              title="No benefits yet"
              {...(canPrice
                ? {
                    action: (
                      <Button
                        variant="accent"
                        onClick={() => adding.show(true)}
                      >
                        Add a benefit
                      </Button>
                    ),
                  }
                : {})}
            />
          ) : (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SegmentedControl
                  label="Benefits"
                  value={view}
                  onChange={(next) =>
                    setView(next === "people" ? "people" : "plans")
                  }
                  options={[
                    { value: "plans", label: "Plans" },
                    { value: "people", label: "Who is on what" },
                  ]}
                />
                {canPrice && (
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={() => adding.show(true)}
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    Add a benefit
                  </Button>
                )}
              </div>
              {canSeeMoney && cost.data && (
                <StatGrid columns={3}>
                  <Stat
                    label="Company pays a month"
                    value={
                      <Money
                        amount={cost.data.employerKobo / 100}
                        decimals
                        size="inherit"
                        className="max-sm:text-body-md"
                      />
                    }
                  />
                  <Stat
                    label="Staff pay a month"
                    value={
                      <Money
                        amount={cost.data.employeeKobo / 100}
                        decimals
                        size="inherit"
                        className="max-sm:text-body-md"
                      />
                    }
                  />
                  <Stat
                    label="People covered"
                    value={String(cost.data.people)}
                  />
                </StatGrid>
              )}
              {view === "plans" ? (
                <TableWrap caption="Benefits, with what the company and staff pay for each">
                  <THead>
                    <TH>Benefit</TH>
                    <TH align="right" className="max-sm:hidden">
                      People
                    </TH>
                    <TH align="right" className="max-sm:hidden">
                      Staff pay
                    </TH>
                    <TH align="right">Company pays</TH>
                    <TH>
                      <span className="sr-only">More</span>
                    </TH>
                  </THead>
                  <TBody>
                    {list.map((plan) => (
                      <PlanRow
                        key={plan.id}
                        plan={plan}
                        actions={actionsFor(plan)}
                        onView={() => viewing.show(plan)}
                      />
                    ))}
                  </TBody>
                </TableWrap>
              ) : (
                <Card>
                  <CardBody>
                    <LoadState
                      loading={
                        enrolments.loading ||
                        (!enrolments.data && !enrolments.error)
                      }
                      error={enrolments.error}
                      subject="who is covered"
                      onRetry={enrolments.reload}
                      skeleton="table"
                      hasData={covered.length > 0}
                    >
                      <Covered
                        rows={covered.filter((row) => showEnded || row.active)}
                        withPlan
                        canEnd={canEnrol}
                        onEnd={endCover}
                      />
                      {ended.length > 0 && !showEnded && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="mt-2"
                          onClick={() => setShowEnded(true)}
                        >
                          Show {ended.length} ended
                        </Button>
                      )}
                    </LoadState>
                  </CardBody>
                </Card>
              )}
            </div>
          )}
        </LoadState>
      )}

      {adding.about && (
        <PlanDialog
          key={adding.key}
          open={adding.open}
          notices={notices.data}
          onClose={adding.close}
          onDone={() => {
            adding.close();
            reload();
          }}
        />
      )}
      {provider.about && (
        <PlanProviderDialog
          key={provider.key}
          open={provider.open}
          plan={provider.about}
          onClose={provider.close}
          onDone={() => {
            provider.close();
            reload();
          }}
        />
      )}
      {viewed && (
        <PlanDrawer
          key={viewing.key}
          open={viewing.open}
          plan={viewed}
          rows={covered.filter((row) => row.planId === viewed.id && row.active)}
          preTaxNotice={notices.data?.preTax ?? null}
          actions={actionsFor(viewed)}
          canEnd={canEnrol}
          onEnd={endCover}
          onClose={viewing.close}
        />
      )}
      {enrolling.about && (
        <EnrolDialog
          key={enrolling.key}
          open={enrolling.open}
          plan={enrolling.about}
          wholeMonthNotice={notices.data?.wholeMonth ?? null}
          onClose={enrolling.close}
          onDone={() => {
            enrolling.close();
            reload();
          }}
        />
      )}
      <ConfirmDialog
        open={ending.open}
        tone="primary"
        title={`End ${ending.about?.planName ?? "cover"} for ${ending.about?.employeeName ?? "them"} today?`}
        confirmLabel="End cover"
        loading={busy}
        notice={refused}
        onClose={ending.close}
        onConfirm={() => void end()}
        body={
          notices.data?.wholeMonth ?? "Payslips already approved do not change."
        }
      />
    </>
  );
}

function PlanRow({
  plan,
  actions,
  onView,
}: {
  plan: ApiBenefitPlan;
  actions: RowActionItem[];
  onView: () => void;
}) {
  return (
    <TR interactive onClick={rowClick(onView)}>
      <TDPrimary
        className="w-full max-w-0 sm:w-1/2"
        title={
          <span className="flex flex-wrap items-center gap-x-3">
            <button
              type="button"
              onClick={onView}
              className="text-left font-medium text-ink underline-offset-4 hover:underline"
            >
              {plan.name}
            </button>
            {plan.archived && <StatusLine tone="quiet">Off</StatusLine>}
          </span>
        }
        subtitle={
          <>
            {[
              plan.provider ?? plan.kindLabel,
              plan.preTax ? "comes off before tax" : null,
            ]
              .filter(Boolean)
              .join(", ")}
            <span className="block sm:hidden">
              {plan.enrolled === 0 ? "Nobody" : people(plan.enrolled)}
            </span>
          </>
        }
      />
      <TD align="right" className="tabular max-sm:hidden">
        {plan.enrolled || <span className="text-muted">Nobody</span>}
      </TD>
      <TD align="right" className="tabular max-sm:hidden">
        {amount(plan.employeeMonthlyKobo)}
      </TD>
      <TD align="right" className="tabular">
        {amount(plan.employerMonthlyKobo)}
        <span className="block text-meta text-muted sm:hidden">
          Staff {amount(plan.employeeMonthlyKobo)}
        </span>
      </TD>
      <TD align="right" className="w-px">
        <RowActions label={`More for ${plan.name}`} items={actions} />
      </TD>
    </TR>
  );
}

/** One plan: what each side pays, how it is taxed, and who is on it. */
function PlanDrawer({
  open,
  plan,
  rows,
  preTaxNotice,
  actions,
  canEnd,
  onEnd,
  onClose,
}: {
  open: boolean;
  plan: ApiBenefitPlan;
  rows: ApiBenefitEnrolment[];
  preTaxNotice: string | null;
  actions: RowActionItem[];
  canEnd: boolean;
  onEnd: (row: ApiBenefitEnrolment) => void;
  onClose: () => void;
}) {
  const [first, ...rest] = actions.filter(
    (item) => item !== "separator" && item.available !== false,
  );
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={plan.name}
      footer={
        first && first !== "separator" ? (
          <div className="flex w-full items-center gap-2">
            <Button variant="accent" onClick={() => first.onSelect?.()}>
              {first.label}
            </Button>
            {rest.length > 0 && (
              <RowActions
                className="ml-auto"
                label={`More for ${plan.name} here`}
                items={rest}
              />
            )}
          </div>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-8">
        <div>
          {plan.archived && (
            <StatusLine tone="quiet" className="mb-4">
              Switched off
            </StatusLine>
          )}
          {plan.description && (
            <p className="mb-5 text-body-sm text-body">{plan.description}</p>
          )}
          <DescriptionList
            layout="rows"
            items={[
              {
                term: "Company pays a month",
                value: amount(plan.employerMonthlyKobo),
              },
              {
                term: "Staff pay a month",
                value: amount(plan.employeeMonthlyKobo),
              },
              { term: "Kind", value: plan.kindLabel },
              ...(plan.provider
                ? [{ term: "Provider", value: plan.provider }]
                : []),
              {
                term: "Tax",
                value: plan.preTax ? "Comes off before tax" : "After tax",
              },
            ]}
          />
          {plan.preTax && preTaxNotice && (
            <p className="mt-4 border-t border-line pt-4 text-body-sm text-muted">
              {preTaxNotice}
            </p>
          )}
        </div>
        <LedgerSection title="Who is covered">
          <Covered rows={rows} canEnd={canEnd} onEnd={onEnd} />
        </LedgerSection>
      </div>
    </Drawer>
  );
}

function Covered({
  rows,
  withPlan = false,
  canEnd,
  onEnd,
}: {
  rows: ApiBenefitEnrolment[];
  /** Name the benefit too, for a list of more than one. */
  withPlan?: boolean;
  canEnd: boolean;
  onEnd: (row: ApiBenefitEnrolment) => void;
}) {
  if (rows.length === 0)
    return (
      <p className="border-t border-line py-4 text-body-sm text-muted">
        Nobody yet.
      </p>
    );
  return (
    <TableWrap
      caption="Who is covered, and what is paid for each of them"
      className={LEDGER_TABLE}
    >
      <THead>
        <TH>Person</TH>
        <TH align="right" className="max-sm:hidden">
          They pay
        </TH>
        <TH align="right">Company pays</TH>
        {canEnd && (
          <TH>
            <span className="sr-only">End cover</span>
          </TH>
        )}
      </THead>
      <TBody>
        {rows.map((row) => (
          <TR key={row.id}>
            <TDPrimary
              title={row.employeeName}
              subtitle={[
                withPlan ? row.planName : null,
                row.active
                  ? `from ${formatDay(row.startedOn)}`
                  : `ended ${row.endedOn ? formatDay(row.endedOn) : ""}`.trim(),
                row.dependants > 0
                  ? `${String(row.dependants)} dependant${row.dependants === 1 ? "" : "s"}`
                  : null,
                /* The figure is this person's own and not the plan's, so
                   somebody comparing two rows knows why they differ. */
                row.priced ? "own price" : null,
              ]
                .filter(Boolean)
                .join(", ")
                .replace(/^./, (first) => first.toUpperCase())}
            />
            <TD align="right" className="tabular max-sm:hidden">
              {amount(row.employeeMonthlyKobo)}
            </TD>
            <TD align="right" className="tabular">
              {amount(row.employerMonthlyKobo)}
              <span className="block text-meta text-muted sm:hidden">
                They pay {amount(row.employeeMonthlyKobo)}
              </span>
            </TD>
            {canEnd && (
              <TD align="right" className="w-px">
                {row.active && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`End cover for ${row.employeeName}`}
                    onClick={() => onEnd(row)}
                  >
                    End
                  </Button>
                )}
              </TD>
            )}
          </TR>
        ))}
      </TBody>
    </TableWrap>
  );
}
