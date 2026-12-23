"use client";

import { sourceNote } from "@/lib/demo";
import { Fragment, useMemo, useState } from "react";
import { AlarmClock, Clock, TriangleAlert } from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardFooter,
  CardHeader,
  EmptyState,
  Money,
  SegmentedControl,
  Select,
  Spinner,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  useToast,
  RowActions,
  LoadState,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import {
  KIND_LABEL,
  STATUS_LABEL,
  dayLabel,
  hoursLabel,
  monthLabel,
  naira,
  recentPeriods,
  spokenHours,
} from "@/lib/api/overtime";
import type { OvertimePolicy, OvertimeStatus } from "@/lib/overtime/derive";
import { usePermissions } from "@/lib/permissions";
import {
  currentPeriod,
  useOvertime,
  useOvertimePolicy,
  type OvertimeRow,
} from "@/lib/store/overtime";
import { useToday } from "@/lib/use-today";
import { DeclineOvertimeModal } from "./decline-overtime";
import { MyOvertime } from "./my-overtime";
import { OvertimeSheet } from "./overtime-sheet";
import { KIND_TONE, STATUS_TONE } from "./tone";

/**
 * Overtime.
 *
 * ## There is no "submit a claim" button, and that is the whole design
 *
 * Every row here came from a clock-out later than a shift end. The primary
 * action is **Work out this month's overtime**, which reads attendance and
 * writes what it finds — because a figure somebody types is a figure somebody
 * can round up, and the clock is already recorded. Anybody looking for the claim
 * form should find the answer in the button instead of in a paragraph.
 *
 * ## One route, two readers
 *
 * `VIEW_SALARIES` sees everybody's and can act on it. Anybody else sees their
 * own, on the same URL, because a link a colleague sends should open for them
 * too. That is the parity rule about one route per concept, rendered by role.
 *
 * ## The two things people get wrong about overtime
 *
 * Both are said in words where they occur rather than in a legend:
 *
 * 1. **Waiting is not paid.** The month's pending count sits above the
 *    table, because the moment to notice it is before the payroll run rather
 *    than in the run's exception list.
 * 2. **A capped day is a question, not a short payment.** Six hours is what the
 *    policy allows in one day; twenty is somebody who went home without
 *    clocking out. The row says so and offers the timesheet.
 */
export function OvertimeScreen({
  startWith = null,
}: {
  startWith?: string | null;
}) {
  const { permissions, loading } = usePermissions();
  const {
    policy,
    loading: policyLoading,
    error: policyError,
  } = useOvertimePolicy();
  const today = useToday();
  const [period, setPeriod] = useState(() => startWith ?? currentPeriod(today));

  if (
    loading ||
    (policyLoading && !policyError && !permissions.has("VIEW_SALARIES"))
  ) {
    return (
      <>
        <PageHeader title="Overtime" />
        <PageBody>
          <span className="flex items-center gap-2 text-body-sm text-muted">
            <Spinner size="sm" />
            Loading
          </span>
        </PageBody>
      </>
    );
  }

  if (permissions.has("VIEW_SALARIES")) {
    return <AllOvertime period={period} onPeriod={setPeriod} />;
  }
  return policy.mayEnter ? (
    <DepartmentOvertime policy={policy} period={period} onPeriod={setPeriod} />
  ) : (
    <OwnOvertime />
  );
}

/* -------------------------------------------------------------------------- */

/** What a staff member sees on this URL. Their own hours, and nothing else. */
function OwnOvertime() {
  return (
    <>
      <PageHeader title="Overtime" />
      <PageBody>
        <MyOvertime
          fallback={
            <Card>
              <EmptyState
                plain
                icon={<AlarmClock aria-hidden="true" />}
                title="No overtime on this sign-in"
                description="This account has no staff record, so there are no clock-outs to work overtime out from."
              />
            </Card>
          }
        />
      </PageBody>
    </>
  );
}

/* -------------------------------------------------------------------------- */

const FILTERS: { value: OvertimeStatus | "ALL"; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "PENDING", label: "Waiting" },
  { value: "APPROVED", label: "Approved" },
  { value: "DECLINED", label: "Declined" },
  { value: "PAID", label: "On a payslip" },
];

/** A head of department: the month's hours for their people, and nothing else. */
function DepartmentOvertime({
  policy,
  period,
  onPeriod,
}: {
  policy: OvertimePolicy;
  period: string;
  onPeriod: (period: string) => void;
}) {
  return (
    <>
      <PageHeader
        title="Overtime"
        action={<MonthSelect value={period} onChange={onPeriod} />}
      />
      <PageBody>
        {/* Another month is another sheet: nothing typed carries over. */}
        <OvertimeSheet key={period} period={period} policy={policy} />
      </PageBody>
    </>
  );
}

function MonthSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (period: string) => void;
}) {
  const today = useToday();
  const periods = useMemo(() => recentPeriods(today, 12), [today]);
  return (
    <div className="w-44">
      <Select
        aria-label="Month"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {!periods.includes(value) && (
          <option value={value}>{monthLabel(value)}</option>
        )}
        {periods.map((option) => (
          <option key={option} value={option}>
            {monthLabel(option)}
          </option>
        ))}
      </Select>
    </div>
  );
}

function AllOvertime({
  period,
  onPeriod,
}: {
  period: string;
  onPeriod: (period: string) => void;
}) {
  const { permissions } = usePermissions();
  const toast = useToast();

  const today = useToday();
  const [status, setStatus] = useState<OvertimeStatus | "ALL">("ALL");
  const [working, setWorking] = useState(false);
  /** Typing the hours, where heads of department do that and this person may too. */
  const [entering, setEntering] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [declining, setDeclining] = useState<OvertimeRow | null>(null);
  /* Frozen separately from `declining` itself: this is the dialog's `key`, so
     closing (declining -> null) must not change it — only a genuinely
     different row should remount the dialog and start it on an empty box. */
  const [decliningKey, setDecliningKey] = useState<string | undefined>(
    undefined,
  );
  if (declining && declining.id !== decliningKey) {
    setDecliningKey(declining.id);
  }

  const overtime = useOvertime({ period, status });
  const { policy, awaitingApproval, shown } = overtime;

  /*
   * Holding RUN_PAYROLL is not enough to be offered this — the company also
   * has to be running overtime at all. `POST /overtime/detect` answers 422
   * "Overtime is switched off. Turn it on in Settings before working it out."
   * and the screen used to render that button twice above the very card that
   * says the feature is off, so the primary action on the page was one the API
   * would always turn down.
   *
   * `policyKnown` is what keeps this from flickering: until the policy has
   * arrived, `enabled` is a default rather than an answer, and hiding the
   * button on a default would take it away from a company that does run
   * overtime for as long as the request is in flight.
   */
  const canWorkOut =
    permissions.has("RUN_PAYROLL") &&
    (!overtime.policyKnown || policy.enabled) &&
    !policy.manualEntry;
  const canDecide = permissions.has("APPROVE_LEAVE_ALL");

  /* Whatever this person may decide on this page, as one press. */
  const waiting = overtime.rows.filter(
    (row) =>
      row.status === "PENDING" && row.employeeId !== overtime.ownEmployeeId,
  );
  const approveWaiting = async () => {
    setWorking(true);
    await run(
      async () => {
        const refused = await overtime.approveMany(
          waiting.map((row) => row.id),
        );
        if (refused.length > 0)
          throw new ApiError(422, "unprocessable", refused.join(" "));
      },
      `${monthLabel(period)} overtime approved`,
      "Some are still waiting",
    );
    setWorking(false);
  };

  const thisMonth = currentPeriod(today);

  /** Every failure shows the API's own words — they name who and what. */
  const run = async (
    action: () => Promise<unknown>,
    done: string,
    not = "That did not work",
  ) => {
    try {
      await action();
      toast.push({ title: done, tone: "success" });
      return true;
    } catch (caught) {
      toast.push({
        title: not,
        tone: "danger",
        detail:
          caught instanceof ApiError
            ? caught.message
            : "Something went wrong. Try again.",
      });
      return false;
    }
  };

  const workOutNow = async () => {
    setWorking(true);
    try {
      const result = await overtime.workOut(period);
      if (result.found === 0) {
        toast.push({
          tone: "info",
          title: `No overtime in ${monthLabel(period)}`,
          detail: `Nobody clocked out more than ${policy.graceMinutes} minutes past their shift.`,
        });
      } else {
        toast.push({
          tone: "success",
          title: `${result.written} ${result.written === 1 ? "day" : "days"} worked out`,
          detail:
            result.skippedPaid > 0
              ? `${result.skippedPaid} already on a payslip, left alone.`
              : undefined,
        });
      }
    } catch (caught) {
      toast.push({
        title: "Could not work it out",
        tone: "danger",
        detail:
          caught instanceof ApiError
            ? caught.message
            : "Something went wrong. Try again.",
      });
    } finally {
      setWorking(false);
    }
  };

  const workOutButton = (
    <Button
      variant="accent"
      size="sm"
      loading={working}
      onClick={() => void workOutNow()}
    >
      <Clock aria-hidden="true" className="size-4" />
      {period === thisMonth
        ? "Work out this month's overtime"
        : `Work out ${monthLabel(period)}`}
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Overtime"
        meta={
          sourceNote(overtime.connected) && (
            <Badge tone="warning" size="sm" dot>
              {sourceNote(overtime.connected)}
            </Badge>
          )
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <MonthSelect value={period} onChange={onPeriod} />
            {canWorkOut && workOutButton}
            {policy.mayEnter && (
              <Button
                variant={
                  entering || (canDecide && waiting.length > 0)
                    ? "secondary"
                    : "accent"
                }
                size="sm"
                onClick={() => setEntering((was) => !was)}
              >
                {entering ? "Back to the list" : "Enter hours"}
              </Button>
            )}
            {!entering &&
              policy.manualEntry &&
              canDecide &&
              waiting.length > 0 && (
                <Button
                  variant="accent"
                  size="sm"
                  loading={working}
                  onClick={() => void approveWaiting()}
                >
                  Approve{" "}
                  {waiting.length === 1
                    ? waiting[0]?.name
                    : `all ${String(waiting.length)}`}
                </Button>
              )}
          </div>
        }
      />

      <PageBody className="flex flex-col gap-6">
        {overtime.policyKnown && !policy.enabled && (
          <Card>
            <EmptyState
              plain
              icon={<AlarmClock aria-hidden="true" />}
              title="Overtime is switched off"
              action={
                permissions.has("MANAGE_SETTINGS") ? (
                  <ButtonLink variant="accent" href="/settings/overtime">
                    Turn on overtime
                  </ButtonLink>
                ) : undefined
              }
            />
          </Card>
        )}

        {entering && policy.mayEnter && (
          <OvertimeSheet
            key={period}
            period={period}
            policy={policy}
            onSent={overtime.reload}
          />
        )}

        {!(entering && policy.mayEnter) && (
          <Card>
            <CardHeader
              title={monthLabel(period)}
              description={
                overtime.loading ? (
                  "Reading the month…"
                ) : overtime.error || shown.count === 0 ? undefined : (
                  <>
                    {!policy.manualEntry && (
                      <>
                        {shown.count} {shown.count === 1 ? "day" : "days"}{" "}
                        ·{" "}
                      </>
                    )}
                    {hoursLabel(shown.minutes)} ·{" "}
                    <Money amount={naira(shown.amountKobo)} decimals />
                  </>
                )
              }
              action={
                <SegmentedControl
                  label="Show"
                  options={FILTERS.map((option) =>
                    option.value === "PENDING" && awaitingApproval.count > 0
                      ? {
                          ...option,
                          label: `${option.label} ${String(awaitingApproval.count)}`,
                        }
                      : option,
                  )}
                  value={status}
                  onChange={setStatus}
                />
              }
            />

            {/* The one loading and failure rule. While the month was being read
              this said "Nothing worked out for" it, and after a failure it said
              so under the failure card. */}
            <LoadState
              loading={overtime.loading}
              error={overtime.error}
              subject={`the overtime for ${monthLabel(period)}`}
              onRetry={overtime.reload}
              skeleton="table"
              hasData={overtime.rows.length > 0}
              className="p-5"
            >
              {overtime.rows.length === 0 ? (
                <EmptyState
                  mood={status === "ALL" ? "nothing" : "search"}
                  icon={<Clock aria-hidden="true" />}
                  title={
                    status === "ALL"
                      ? policy.manualEntry
                        ? `No overtime for ${monthLabel(period)} yet`
                        : `Nothing worked out for ${monthLabel(period)}`
                      : `No ${(FILTERS.find((f) => f.value === status)?.label ?? "").toLowerCase()} overtime in ${monthLabel(period)}`
                  }
                  description={
                    status === "ALL" && policy.manualEntry
                      ? "Heads of department enter it and send it here for approval."
                      : status === "ALL" && !canWorkOut
                        ? "Somebody who runs payroll works the month out from attendance."
                        : undefined
                  }
                  action={
                    status !== "ALL" ? (
                      <Button size="sm" onClick={() => setStatus("ALL")}>
                        Show every status
                      </Button>
                    ) : canWorkOut ? (
                      workOutButton
                    ) : undefined
                  }
                />
              ) : (
                <>
                  <div className="hidden sm:block">
                    <TableWrap
                      className="rounded-none border-0 border-t"
                      caption={`Overtime in ${monthLabel(period)}`}
                    >
                      <THead>
                        <TH>Who</TH>
                        <TH>{policy.manualEntry ? "Entered by" : "Day"}</TH>
                        <TH align="right">Hours</TH>
                        <TH>Kind</TH>
                        <TH align="right">Comes to</TH>
                        <TH>Status</TH>
                        <TH>
                          <span className="sr-only-focusable">Decision</span>
                        </TH>
                      </THead>
                      <TBody>
                        {overtime.rows.map((row) => (
                          <Fragment key={row.id}>
                            <OvertimeTableRow
                              row={row}
                              policy={policy}
                              own={row.employeeId === overtime.ownEmployeeId}
                              canDecide={canDecide}
                              busy={busy === row.id}
                              onApprove={async () => {
                                setBusy(row.id);
                                await run(
                                  () => overtime.approve(row.id),
                                  "Approved",
                                );
                                setBusy(null);
                              }}
                              onDecline={() => setDeclining(row)}
                            />
                          </Fragment>
                        ))}
                      </TBody>
                    </TableWrap>
                  </div>

                  <ul className="divide-y divide-line border-t border-line sm:hidden">
                    {overtime.rows.map((row) => (
                      <OvertimeCard
                        key={row.id}
                        row={row}
                        policy={policy}
                        own={row.employeeId === overtime.ownEmployeeId}
                        canDecide={canDecide}
                        busy={busy === row.id}
                        onApprove={async () => {
                          setBusy(row.id);
                          await run(() => overtime.approve(row.id), "Approved");
                          setBusy(null);
                        }}
                        onDecline={() => setDeclining(row)}
                      />
                    ))}
                  </ul>
                </>
              )}
            </LoadState>

            <CardFooter>
              <div className="min-w-0">
                <p className="text-body-sm text-muted">
                  Approved hours go on that month&rsquo;s payroll.
                </p>
                {/* The API caps a page at 100 rows. Saying so beats a total that
                  quietly disagrees with the rows above it. */}
                {overtime.total > overtime.rows.length && (
                  <p className="mt-1 text-body-sm text-muted">
                    The first {overtime.rows.length} of {overtime.total} days
                    are shown, and the figures above cover those.
                  </p>
                )}
              </div>
              <div className="flex shrink-0 gap-2">
                <ButtonLink size="sm" href="/settings/overtime">
                  Settings
                </ButtonLink>
                <ButtonLink size="sm" href="/payroll">
                  Monthly payroll
                </ButtonLink>
              </div>
            </CardFooter>
          </Card>
        )}
      </PageBody>

      <DeclineOvertimeModal
        key={decliningKey}
        open={declining !== null}
        row={declining}
        onClose={() => setDeclining(null)}
        onDecline={async (reason) => {
          if (!declining) return;
          const target = declining;
          setBusy(target.id);
          const ok = await run(
            () => overtime.decline(target.id, reason),
            "Turned down. They can see why.",
          );
          setBusy(null);
          if (ok) setDeclining(null);
        }}
      />
    </>
  );
}

/* -------------------------------------------------------------------------- */

function OvertimeTableRow({
  row,
  policy,
  own,
  canDecide,
  busy,
  onApprove,
  onDecline,
}: {
  row: OvertimeRow;
  policy: OvertimePolicy;
  own: boolean;
  canDecide: boolean;
  busy: boolean;
  onApprove: () => void;
  onDecline: () => void;
}) {
  /* The uncapped figure is only known where the derivation ran locally. Where it
     is, it is the useful half of the sentence — twenty hours reads as a
     forgotten clock-out in a way "capped" alone does not. */
  const cappedLine =
    row.rawMinutes !== null && row.rawMinutes > row.minutes
      ? `The clock said ${hoursLabel(row.rawMinutes)}. Capped at ${spokenHours(policy.dailyCapMinutes)}. Check whether they forgot to clock out.`
      : `Capped at ${spokenHours(policy.dailyCapMinutes)}. Check whether they forgot to clock out.`;

  const hasNote = row.atCap || row.declinedReason !== null;

  return (
    <>
      <TR className={hasNote ? "[&>*]:pb-1.5" : undefined}>
        <TDPrimary
          avatar={row.name}
          title={row.name}
          subtitle={row.employeeNo ?? undefined}
        />
        <TD className="tabular whitespace-nowrap">
          {row.wholeMonth
            ? policy.manualEntry
              ? (row.enteredBy ?? "By hand")
              : "Whole month"
            : dayLabel(row.onDate)}
        </TD>
        <TD
          align="right"
          className="tabular whitespace-nowrap font-medium text-ink"
        >
          {hoursLabel(row.minutes)}
        </TD>
        <TD>
          <Badge tone={KIND_TONE[row.kind]} size="sm">
            {KIND_LABEL[row.kind]} {row.rate}&times;
          </Badge>
        </TD>
        <TD align="right" className="whitespace-nowrap">
          <Money amount={naira(row.amountKobo)} decimals />
        </TD>
        <TD>
          <Badge tone={STATUS_TONE[row.status]} size="sm" dot>
            {STATUS_LABEL[row.status]}
          </Badge>
        </TD>
        <TD>
          <div className="flex justify-end gap-1.5 whitespace-nowrap">
            {row.status === "PAID" ? null : own ? (
              /* The API refuses this and so does the interface. A button that
                 answers "you cannot approve your own overtime" was a design
                 failure one click earlier. */
              <span className="text-body-sm text-muted">
                Yours: somebody else approves it
              </span>
            ) : !canDecide ? null : (
              <RowActions
                label={`More actions for ${row.name}'s overtime`}
                items={[
                  ...(row.status !== "APPROVED"
                    ? [
                        {
                          label: "Approve",
                          disabled: busy,
                          onSelect: onApprove,
                        },
                      ]
                    : []),
                  ...(row.status !== "DECLINED"
                    ? [
                        {
                          label: "Decline",
                          disabled: busy,
                          onSelect: onDecline,
                        },
                      ]
                    : []),
                ]}
              />
            )}
          </div>
        </TD>
      </TR>

      {hasNote && (
        <TR>
          <TD colSpan={7} className="pt-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {row.atCap && (
                <>
                  <span className="flex items-center gap-2 text-body-sm text-body">
                    <TriangleAlert
                      aria-hidden="true"
                      className="size-4 shrink-0 text-warning-text"
                    />
                    {cappedLine}
                  </span>
                  <ButtonLink size="sm" href="/people/attendance">
                    Fix record
                  </ButtonLink>
                </>
              )}
              {row.declinedReason && (
                <span className="text-body-sm text-body">
                  Turned down &mdash; {row.declinedReason}
                </span>
              )}
            </div>
          </TD>
        </TR>
      )}
    </>
  );
}

/** `OvertimeTableRow`'s sibling: the same entry, as a card instead of a row. */
function OvertimeCard({
  row,
  policy,
  own,
  canDecide,
  busy,
  onApprove,
  onDecline,
}: {
  row: OvertimeRow;
  policy: OvertimePolicy;
  own: boolean;
  canDecide: boolean;
  busy: boolean;
  onApprove: () => void;
  onDecline: () => void;
}) {
  const cappedLine =
    row.rawMinutes !== null && row.rawMinutes > row.minutes
      ? `The clock said ${hoursLabel(row.rawMinutes)}. Capped at ${spokenHours(policy.dailyCapMinutes)}. Check whether they forgot to clock out.`
      : `Capped at ${spokenHours(policy.dailyCapMinutes)}. Check whether they forgot to clock out.`;

  return (
    <li className="flex flex-col gap-2 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={row.name} size="sm" />
          <div className="min-w-0">
            <p className="font-medium text-ink">{row.name}</p>
            {row.employeeNo && (
              <p className="text-meta text-muted">{row.employeeNo}</p>
            )}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="tabular font-medium text-ink">
            {hoursLabel(row.minutes)}
          </p>
          <p className="tabular text-body-sm text-muted">
            <Money amount={naira(row.amountKobo)} decimals />
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="tabular text-body-sm text-muted">
          {row.wholeMonth
            ? `By ${row.enteredBy ?? "hand"}`
            : dayLabel(row.onDate)}
        </span>
        <Badge tone={KIND_TONE[row.kind]} size="sm">
          {KIND_LABEL[row.kind]} {row.rate}&times;
        </Badge>
        <Badge tone={STATUS_TONE[row.status]} size="sm" dot>
          {STATUS_LABEL[row.status]}
        </Badge>
      </div>

      {row.atCap && (
        <p className="flex items-start gap-2 text-body-sm text-body">
          <TriangleAlert
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-warning-text"
          />
          {cappedLine}
        </p>
      )}
      {row.atCap && (
        <div>
          <ButtonLink size="sm" href="/people/attendance">
            Fix record
          </ButtonLink>
        </div>
      )}
      {row.declinedReason && (
        <p className="text-body-sm text-body">
          Turned down &mdash; {row.declinedReason}
        </p>
      )}

      {row.status === "PAID" ? null : own ? (
        <p className="text-body-sm text-muted">
          Yours: somebody else approves it
        </p>
      ) : (
        canDecide && (
          <div className="flex gap-1.5">
            {row.status !== "APPROVED" && (
              <Button
                variant="approve"
                size="sm"
                loading={busy}
                onClick={onApprove}
              >
                Approve
              </Button>
            )}
            {row.status !== "DECLINED" && (
              <Button size="sm" disabled={busy} onClick={onDecline}>
                Decline
              </Button>
            )}
          </div>
        )
      )}
    </li>
  );
}
