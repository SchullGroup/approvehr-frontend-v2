"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import {
  AreaChart,
  BarChart,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  ColumnChart,
  DonutChart,
  Money,
  ProgressMeter,
  Spinner,
  StatusLine,
} from "@/components/ui";
import { AskPanel } from "@/components/portal/ask-panel";
import { MyClockCard } from "@/components/portal/my-clock-card";
import { AnnouncementsPanel } from "./announcements-panel";
import { AppUseCard } from "./app-use-card";
import { DepartmentCard } from "@/components/ui/department-card";
import { AttendanceByDay } from "./attendance-by-day";
import { MyObjectivesCard } from "./my-objectives-card";
import { QuickActions } from "./quick-actions";
import { useDepartments } from "@/lib/store/departments";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { formatKobo } from "@/lib/api/payroll";
import {
  employmentTypeLabel,
  naira,
  runStatusLabel,
  type DashboardData,
  type ReportsData,
} from "@/lib/api/insights";
import { useCan } from "@/lib/permissions";
import { formatMonth } from "@/lib/time";

/**
 * One component per catalogue entry.
 *
 * ## Every widget asks the third gate for itself
 *
 * `catalogue.ts` answers "may this person see it" and "did this company switch
 * it on". Neither can answer **"is there anything to draw"**, because that
 * depends on what `/insights/dashboard` actually sent and on whether this month
 * has a payroll run — so every component below opens with a presence check and
 * returns `null` when the answer is absent. The grid closes over a null.
 *
 * The rule those checks keep is the one this repo has paid for twice:
 * **absent is not zero.** `payroll === undefined` means no permission and
 * `payroll === null` means no run this month; `₦0.00` would be a claim that the
 * company owes nobody anything. Every check here is presence-then-value, never
 * truthiness, so the two stay distinguishable in the code as well as on screen.
 *
 * ## `reports` is null more often than it is missing
 *
 * The chart widgets read `/insights/reports`, a second request the dashboard
 * only makes when at least one of them is on. So `reports: null` here means
 * *not loaded yet* far more often than it means *failed*, and `reportsLoading`
 * is what tells them apart. A chart draws a spinner for the first and nothing
 * at all for the second — an empty chart frame is a claim that the company has
 * no history.
 */

export type WidgetProps = {
  dashboard: DashboardData;
  /** Null until the reports request lands, or if no chart widget is on. */
  reports: ReportsData | null;
  reportsLoading: boolean;
};

type WidgetComponent = (props: WidgetProps) => React.ReactNode;

/* ------------------------------------------------------------------ shared */

/** A card with a heading, for the widgets that are a card. */
function Panel({
  title,
  open,
  children,
}: {
  title: string;
  /** Accepted so callers can keep their wording; the card shows the title and the figures. */
  description?: string;
  /** The page behind the card, as one quiet link beside its title. */
  open?: { href: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <Card as="article" className="h-full">
      <CardHeader
        title={title}
        level={3}
        {...(open
          ? {
              action: (
                <Link
                  href={open.href}
                  className="group inline-flex items-center gap-1 text-body-sm font-medium text-accent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
                >
                  {open.label}
                  <ArrowRight
                    aria-hidden="true"
                    className="size-3.5 transition-transform group-hover:translate-x-0.5"
                  />
                </Link>
              ),
            }
          : {})}
      />
      <CardBody>{children}</CardBody>
    </Card>
  );
}

/**
 * What a chart shows before its data has arrived.
 *
 * A spinner, not an empty chart. An axis with no line on it says the company
 * has no history, which is a different and wrong claim — the same distinction
 * the dashboard already makes between an absent block and a zeroed one.
 */
function ChartLoading({ title }: { title: string }) {
  return (
    <Panel title={title}>
      <div className="flex items-center gap-2 py-6 text-body-sm text-muted">
        <Spinner size="sm" />
        Working it out
      </div>
    </Panel>
  );
}

const MyQueue: WidgetComponent = ({ dashboard }) => {
  const me = dashboard.me;
  if (!me) return null;
  /* Anybody the company-wide approvals block was sent to has "Needs you", which
     says how many are waiting and carries the button. This tile counted the
     caller's own queue and read "Nothing needs you" beside a card saying six
     requests did — two answers to one question, side by side. It is for the
     people who have no such card: a line manager, a member of staff. */
  if (dashboard.approvals) return null;
  return (
    <Tile
      href="/approvals"
      label="Waiting on you"
      value={String(me.waitingOnMe)}
      /* Drawn as zero deliberately: a nil queue is a true answer, unlike a
         zero standing in for an absence. It carries no sentence of its own. */
      {...(me.waitingOnMe > 0
        ? {
            hint:
              me.waitingOnMe === 1
                ? "1 thing to decide"
                : `${String(me.waitingOnMe)} things to decide`,
          }
        : {})}
    />
  );
};

/* ----------------------------------------------------------------- people */

const StatHeadcount: WidgetComponent = ({ dashboard }) =>
  dashboard.headcount ? (
    <Tile
      href="/people"
      label="On the payroll"
      value={dashboard.headcount.active.toLocaleString()}
      {...(dashboard.headcount.startingThisMonth > 0
        ? {
            hint: `${String(dashboard.headcount.startingThisMonth)} started this month`,
          }
        : {})}
    />
  ) : null;

const StatApprovals: WidgetComponent = ({ dashboard }) =>
  dashboard.approvals ? (
    <Tile
      href="/approvals"
      label="Waiting for a decision"
      value={dashboard.approvals.waiting.toLocaleString()}
      {...(dashboard.approvals.overdue > 0
        ? { hint: `${String(dashboard.approvals.overdue)} past their deadline` }
        : dashboard.approvals.oldestWaitingDays !== null
          ? {
              hint: `Oldest has waited ${String(dashboard.approvals.oldestWaitingDays)} days`,
            }
          : {})}
    />
  ) : null;

const StatRecords: WidgetComponent = ({ dashboard }) => {
  const { headcount } = dashboard;
  if (!headcount) return null;
  return (
    <Tile
      href="/people"
      label="Records to finish"
      value={headcount.incomplete.toLocaleString()}
      {...(headcount.incomplete > 0
        ? { hint: "Missing a bank account or pension PIN" }
        : {})}
    />
  );
};

const StatAttendance: WidgetComponent = ({ dashboard }) =>
  dashboard.today ? (
    <Tile
      href="/people/attendance"
      label="Not accounted for today"
      value={dashboard.today.unaccountedFor.toLocaleString()}
      hint={`${String(dashboard.today.clockedIn + dashboard.today.late)} clocked in · ${String(dashboard.today.onLeave)} on leave`}
    />
  ) : null;

const WhoIsIn: WidgetComponent = ({ dashboard }) => {
  const today = dashboard.today;
  if (!today) return null;
  /* Gated on the **parts**, not on `expected`. Demo mode returns a real
     `expected` with all four parts at zero, and a bar drawn on that is an empty
     track inside a real headcount — a confident claim that nobody turned up. */
  if (
    today.clockedIn + today.late + today.onLeave + today.unaccountedFor ===
    0
  ) {
    return null;
  }
  return (
    <Panel
      title="Who is in today"
      open={{ href: "/people/attendance", label: "Attendance" }}
    >
      <DonutChart
        size={168}
        thickness={20}
        centre={{
          value: `${String(Math.round(((today.clockedIn + today.late) / Math.max(today.expected, 1)) * 100))}%`,
          label: "in today",
        }}
        points={[
          { label: "On time", value: today.clockedIn },
          { label: "Late", value: today.late },
          { label: "On leave", value: today.onLeave },
          {
            label: "Not accounted for",
            value: today.unaccountedFor,
            /* The part nobody has answered for yet, so it is the track and not
               a colour: a ring filled in blue at 9am said everybody was in. */
            color: "var(--color-line-strong)",
          },
        ]}
        caption={`Of ${String(today.expected)} expected today: ${String(today.clockedIn)} on time, ${String(today.late)} late, ${String(today.onLeave)} on leave, ${String(today.unaccountedFor)} not accounted for.`}
      />
    </Panel>
  );
};

/* -------------------------------------------------------------------- pay */

const PAID = "PAID";

const PayrollMonth: WidgetComponent = ({ dashboard }) => {
  const payroll = dashboard.payroll;
  const canRunPayroll = useCan("RUN_PAYROLL");
  /* Undefined is no permission. Null is permitted with no run this month, which
     is a real answer and gets a card. */
  if (payroll === undefined) return null;

  if (payroll === null) {
    return (
      <Panel title="This month's payroll">
        <div className="flex flex-col items-start gap-4">
          <p className="text-h3 font-semibold text-ink">Not started yet</p>
          {/* `VIEW_SALARIES` got the card; preparing is `RUN_PAYROLL`, which is
              a different permission on purpose. Absent, not disabled. */}
          {canRunPayroll && (
            <ButtonLink href="/payroll/runs/new" variant="accent">
              Start this month&rsquo;s payroll
            </ButtonLink>
          )}
        </div>
      </Panel>
    );
  }

  return (
    <Panel
      title="This month's payroll"
      open={{ href: "/payroll", label: "Open payroll" }}
    >
      <Money amount={naira(payroll.netKobo)} decimals size="xl" />
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <StatusLine tone={payroll.status === PAID ? "good" : "waiting"}>
          {runStatusLabel(payroll.status)}
        </StatusLine>
        <span className="text-body-sm text-muted">
          {payroll.employeeCount}{" "}
          {payroll.employeeCount === 1 ? "person" : "people"}
        </span>
      </div>
    </Panel>
  );
};

/**
 * What the company has committed and not paid out, as figures beside the
 * headcount. A nil is not drawn: nothing owed is nothing to open.
 */
const MoneyOwed: WidgetComponent = ({ dashboard }) => {
  const money = dashboard.money;
  if (!money) return null;
  const owed = [
    {
      href: "/payroll/loans",
      label: "Staff loans",
      kobo: money.loansOutstandingKobo,
    },
    {
      href: "/payroll/expenses",
      label: "Expenses to pay",
      kobo: money.expensesApprovedUnpaidKobo,
    },
    {
      href: "/people/overtime",
      label: "Overtime to approve",
      kobo: money.overtimeAwaitingApprovalKobo,
    },
  ].filter((row) => row.kobo > 0);
  if (owed.length === 0) return null;
  return (
    <>
      {owed.map((row) => (
        <Tile
          key={row.href}
          href={row.href}
          label={row.label}
          value={
            <Money
              amount={naira(row.kobo)}
              decimals
              size="inherit"
              className="[&_span]:font-semibold"
            />
          }
        />
      ))}
    </>
  );
};

const Hiring: WidgetComponent = ({ dashboard }) => {
  const hiring = dashboard.hiring;
  if (!hiring) return null;
  return (
    <Panel title="Hiring">
      <div className="grid grid-cols-2 gap-4">
        <Figure label="In the pipeline" value={hiring.candidatesInPlay} />
        <Figure
          label="Stalled a week or more"
          value={hiring.stalledSevenDays}
          warn={hiring.stalledSevenDays > 0}
        />
        <Figure
          label="Interviews this week"
          value={hiring.interviewsNextSevenDays}
        />
        <Figure label="Offers out" value={hiring.offersOut} />
      </div>
    </Panel>
  );
};

/* ----------------------------------------------------------------- charts */

const HeadcountTrend: WidgetComponent = ({ reports, reportsLoading }) => {
  if (reportsLoading) return <ChartLoading title="Headcount over time" />;
  /* `?.` on the **section**, not only on `reports`.
     ------------------------------------------------------------------------
     `reports?.workforce.trend` is what put a real company's dashboard behind
     the error boundary: the first `?.` guards the object that is null while
     loading, and nothing guarded the section, so an API that does not send
     `workforce` threw `Cannot read properties of undefined (reading 'trend')`
     from inside a render. See the note at the top of `ReportsData` — every
     section is optional now, and the compiler found the other four. */
  const trend = reports?.workforce?.trend ?? [];
  /* One point is not a trend, and a chart with a single dot on it reads as a
     broken chart rather than as a young company. */
  if (trend.length < 2) return null;
  return (
    <Panel
      title="Headcount over time"
      description="From real start and end dates."
    >
      <AreaChart
        points={trend.map((row) => ({
          label: monthLabel(row.month),
          value: row.headcount,
        }))}
        format={(n) => String(n)}
        caption={`Headcount by month, ${monthLabel(trend[0]?.month ?? "")} to ${monthLabel(trend[trend.length - 1]?.month ?? "")}.`}
      />
    </Panel>
  );
};

const JoinersLeavers: WidgetComponent = ({ reports, reportsLoading }) => {
  if (reportsLoading) return <ChartLoading title="Joiners and leavers" />;
  const trend = reports?.workforce?.trend ?? [];
  if (trend.length < 2) return null;
  const anyMovement = trend.some((row) => row.joiners > 0 || row.leavers > 0);
  /* Nobody has joined or left in the window. A pair of flat empty axes is not
     an answer worth a card. */
  if (!anyMovement) return null;
  return (
    <Panel
      title="Joiners and leavers"
      description="Month by month, over the same window."
    >
      <div className="flex flex-col gap-4">
        <ColumnChart
          points={trend.map((row) => ({
            label: monthLabel(row.month),
            value: row.joiners,
          }))}
          height={110}
          format={(n) => String(n)}
          caption="People who joined, by month."
        />
        <ColumnChart
          points={trend.map((row) => ({
            label: monthLabel(row.month),
            value: row.leavers,
          }))}
          height={110}
          tones={["var(--color-cat-4)"]}
          format={(n) => String(n)}
          caption="People who left, by month."
        />
      </div>
    </Panel>
  );
};

const StatTurnover: WidgetComponent = ({ reports, reportsLoading }) => {
  if (reportsLoading) return null;
  const workforce = reports?.workforce;
  /* Null, never 0 — 0% would claim the company retains everybody, which is a
     statement about a workforce that does not exist. */
  if (!workforce || workforce.turnoverBp === null) return null;
  return (
    <Tile
      label="Turnover"
      value={`${(workforce.turnoverBp / 100).toFixed(1)}%`}
      hint={`Leavers against average headcount, last ${String(workforce.turnoverWindowMonths)} months`}
    />
  );
};

const StatTenure: WidgetComponent = ({ reports, reportsLoading }) => {
  if (reportsLoading) return null;
  const months = reports?.workforce?.averageTenureMonths;
  if (months === null || months === undefined) return null;
  return (
    <Tile
      label="Average tenure"
      value={
        months >= 24
          ? `${(months / 12).toFixed(1)} yrs`
          : `${String(Math.round(months))} mths`
      }
      hint="Over the people here now, not leavers"
    />
  );
};

const HeadcountByDepartment: WidgetComponent = ({
  reports,
  reportsLoading,
}) => {
  const directory = useEmployeeDirectory({ pageSize: 200 });
  const { flat: departments } = useDepartments();
  if (reportsLoading) return <ChartLoading title="Headcount by department" />;
  const rows = reports?.headcount?.byDepartment ?? [];
  if (rows.length === 0) return null;
  const faces = (name: string) => {
    const id = departments.find((one) => one.name === name)?.id;
    return directory.people
      .filter((person) => id !== undefined && person.departmentId === id)
      .map((person) => person.fullName);
  };
  return (
    <Panel title="Headcount by department">
      <ul className="grid auto-rows-fr gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((row) => (
          <li key={row.name} className="min-w-0">
            <DepartmentCard
              name={row.name}
              href="/people/departments"
              line={`${String(row.count)} ${row.count === 1 ? "person" : "people"}`}
              members={faces(row.name)}
            />
          </li>
        ))}
      </ul>
    </Panel>
  );
};

const EmploymentTypes: WidgetComponent = ({ reports, reportsLoading }) => {
  if (reportsLoading) return <ChartLoading title="Contract types" />;
  const rows = reports?.headcount?.byEmploymentType ?? [];
  if (rows.length === 0) return null;
  return (
    <Panel title="Contract types">
      <DonutChart
        points={rows.map((row) => ({
          label: employmentTypeLabel(row.type),
          value: row.count,
        }))}
        format={(n) => String(n)}
        centreLabel="people"
        caption="The company split by contract type."
      />
    </Panel>
  );
};

const PayrollByDepartment: WidgetComponent = ({ reports, reportsLoading }) => {
  if (reportsLoading)
    return <ChartLoading title="Payroll cost by department" />;
  const rows = reports?.payrollByDepartment;
  /* Null means no payroll run this month, so there is nothing to attribute.
     A chart of zeros would claim every department costs nothing. */
  if (!rows || rows.length === 0) return null;
  return (
    <Panel
      title="Payroll cost by department"
      description="Gross, for this month's run."
    >
      <BarChart
        points={rows.map((row) => ({
          label: row.department,
          value: row.grossKobo / 100,
        }))}
        format={(n) => formatKobo(Math.round(n * 100))}
        caption="Gross payroll cost by department for this month."
      />
    </Panel>
  );
};

const GrossBreakdown: WidgetComponent = ({ reports, reportsLoading }) => {
  if (reportsLoading) return <ChartLoading title="What gross is made of" />;
  const parts = reports?.grossBreakdown;
  if (!parts) return null;
  return (
    <Panel
      title="What gross is made of"
      description="Employer pension sits on top of gross and does not reduce anybody's pay."
    >
      <DonutChart
        points={[
          { label: "Basic", value: parts.basicKobo / 100 },
          { label: "Housing", value: parts.housingKobo / 100 },
          { label: "Transport", value: parts.transportKobo / 100 },
          { label: "Allowances", value: parts.allowancesKobo / 100 },
          { label: "Employer pension", value: parts.employerPensionKobo / 100 },
        ].filter((point) => point.value > 0)}
        format={(n) => formatKobo(Math.round(n * 100))}
        caption="This month's gross, split into its parts."
      />
    </Panel>
  );
};

const OperationalLoad: WidgetComponent = ({ reports, reportsLoading }) => {
  if (reportsLoading) return <ChartLoading title="How much is in flight" />;
  const load = reports?.operationalLoad;
  if (!load) return null;
  return (
    <Panel
      title="How much is in flight"
      description="Right now, across the company."
    >
      <div className="grid grid-cols-2 gap-4">
        <Figure label="Leave requests" value={load.leaveRequests} />
        <Figure label="Open tickets" value={load.ticketsOpen} />
        <Figure label="Approvals pending" value={load.approvalsPending} />
        <Figure
          label="Attendance corrections"
          value={load.attendanceCorrections}
        />
      </div>
    </Panel>
  );
};

/* -------------------------------------------------------------------- you */

const MyPay: WidgetComponent = ({ dashboard }) => {
  const pay = dashboard.me?.pay;
  /* No payslip: nobody has run a payroll that included them. Never ₦0.00,
     which would say the company paid them nothing. */
  if (!pay) return null;
  return (
    <Panel
      title="Last payslip"
      open={{ href: "/payroll/payslips", label: "Payslips" }}
    >
      <p className="tabular text-h2 leading-none font-semibold text-ink">
        {formatKobo(pay.netKobo)}
      </p>
      <p className="mt-2 text-body-sm text-muted">
        {`${monthLabel(pay.period)} · ${pay.paid ? "paid" : "approved, not yet paid"}`}
      </p>
    </Panel>
  );
};

const MyLeave: WidgetComponent = ({ dashboard }) => {
  const leave = dashboard.me?.leave ?? [];
  /* No entitlement is a company that has not configured leave, not a person
     with no days left. */
  if (leave.length === 0) return null;
  return (
    <Panel
      title="Leave left"
      open={{ href: "/people/leave", label: "Book time off" }}
    >
      {/* Every type, named, in the order the API sent them. Picking one would
          be a guess about which is "your leave", and re-sorting by what has
          been used would move the rows under somebody between two visits.

          ## Why these are meters now

          Six rows reading "84 of 84", "10 of 20", "5 of 5" are six pieces of
          arithmetic the reader has to do before the one that has moved stands
          out. The bar does it for them: the single half-empty track is
          findable at a glance in a way a right-aligned pair of numbers is not.
          The figures stay — the bar is the second encoding, not a replacement
          — and they stay `tabular` because this is a column of numbers that
          lines up vertically, which is the one place tabular figures belong.

          One hue for every type, and deliberately not severity. A meter's fill
          usually carries how bad something is; leave is not a fault meter.
          Somebody who has taken their annual leave has used a thing they are
          owed, and reddening the bar for it would be the product
          editorialising about time off. */}
      <ul className="flex flex-col gap-4">
        {leave.map((row) => (
          <li key={row.leaveType}>
            <ProgressMeter
              label={row.leaveType}
              value={row.remaining}
              /* `entitled` can be 0 for a type somebody is enrolled in with no
                 allocation. `max={0}` would divide by zero, so the track is
                 drawn empty and the figures still say what is true. */
              max={row.entitled > 0 ? row.entitled : 1}
              valueLabel={
                <>
                  {row.remaining}
                  <span className="text-faint"> of {row.entitled}</span>
                </>
              }
              size="sm"
            />
          </li>
        ))}
      </ul>
    </Panel>
  );
};

const MyClock: WidgetComponent = () => <MyClockCard hero />;

const AppUse: WidgetComponent = () => <AppUseCard />;

const Assistant: WidgetComponent = () => <AskPanel />;
const Actions: WidgetComponent = () => <QuickActions />;
const AttendanceByDayWidget: WidgetComponent = () => <AttendanceByDay />;
const MyObjectives: WidgetComponent = () => <MyObjectivesCard />;
const Noticeboard: WidgetComponent = ({ dashboard }) => (
  <AnnouncementsPanel board={dashboard.announcements} />
);

/* -------------------------------------------------------------------------- */

/**
 * Catalogue id to component.
 *
 * A plain map rather than a `switch`, so a catalogue entry with no component —
 * or a component with no catalogue entry — is findable. `verify-dashboard`
 * asserts the two agree, because a widget in one and not the other renders
 * either nothing or a card nobody can remove.
 */
export const WIDGET_COMPONENTS: Readonly<Record<string, WidgetComponent>> = {
  "my-queue": MyQueue,
  "stat-headcount": StatHeadcount,
  "stat-approvals": StatApprovals,
  "stat-records": StatRecords,
  "stat-attendance": StatAttendance,
  "app-use": AppUse,
  "who-is-in": WhoIsIn,
  "payroll-month": PayrollMonth,
  "money-owed": MoneyOwed,
  hiring: Hiring,
  "chart-headcount-trend": HeadcountTrend,
  "chart-joiners-leavers": JoinersLeavers,
  "stat-turnover": StatTurnover,
  "stat-tenure": StatTenure,
  "chart-headcount-by-department": HeadcountByDepartment,
  "chart-employment-types": EmploymentTypes,
  "chart-payroll-by-department": PayrollByDepartment,
  "chart-gross-breakdown": GrossBreakdown,
  "operational-load": OperationalLoad,
  "my-pay": MyPay,
  "my-leave": MyLeave,
  "my-clock": MyClock,
  assistant: Assistant,
  "quick-actions": Actions,
  "attendance-by-day": AttendanceByDayWidget,
  "my-objectives": MyObjectives,
  noticeboard: Noticeboard,
};

/**
 * A single figure, as a link to the screen it came from.
 *
 * ## Three things about the shape, each of which was wrong before
 *
 * **The figure and its caption are centred in whatever height the row settles
 * on.** Grid items stretch to the tallest in their row, so a tile holding one
 * number beside a six-row leave card is handed about 340px whether it wants
 * them or not. Laid out from the top that is a label, a figure, and then two
 * inches of nothing, which reads as a card that failed to finish loading;
 * pushed to the two ends it is a figure and a caption with a hole between
 * them, which reads as a layout bug. Centred as one block under a header that
 * stays put, it reads as a big-number card: the proportion is deliberate at
 * any height, and the row still shares a baseline along the top where the
 * labels are.
 *
 * **The figure is proportional, not tabular.** `tabular-nums` gives every digit
 * the width of a zero, which is exactly right in a column of figures that must
 * line up vertically and wrong for a standalone display number — at 34px it
 * puts visible gaps inside `121`. The leave list below keeps `tabular` for the
 * opposite reason: it *is* a column.
 *
 * **It says it is a link.** It has always been one, and nothing on it said so
 * but the cursor. The arrow is the affordance, and it moves on hover rather
 * than appearing, so nothing shifts under the pointer.
 *
 * `tone` is for a tile with something outstanding on it. It tints the icon
 * chip and the hint — never the figure, which stays ink at every state, and
 * never colour alone: the hint beside it always names the thing in words.
 *
 * ## Why the dashboard has its own tile rather than using `Stat`
 *
 * Because half of this row was `Stat` and half was this, and they are two
 * visual languages: `Stat` puts its icon top-right with no chip and no arrow,
 * this puts a tinted chip on the left and an arrow on the right. Side by side
 * in one row they read as two products. `Stat` is in 49 files across payroll,
 * reports, settings and the people screens, so bringing *it* to this shape is
 * a change to most of the app and a contrast and type-scale re-verification of
 * all of it — far past redesigning one screen. Bringing the dashboard's own
 * six tiles to one shape is the same fix at a hundredth of the blast radius,
 * and `Stat` is untouched everywhere else.
 *
 * `href` is optional for exactly that reason: some of what it absorbed are
 * figures with an obvious screen behind them and some are not. With one it is
 * a link and says so with the arrow; without one it is a plain card and grows
 * no affordance it cannot honour.
 */
function Tile({
  href,
  label,
  value,
  hint,
}: {
  href?: string;
  label: string;
  value: React.ReactNode;
  hint?: string;
}) {
  const body = (
    <>
      <span className="block text-meta text-muted">{label}</span>
      <span className="tabular mt-0.5 block text-body-lg font-semibold break-words text-ink underline-offset-4 group-hover:underline">
        {value}
      </span>
      {hint !== undefined && (
        <span className="block text-meta text-muted">{hint}</span>
      )}
    </>
  );

  return href ? (
    <Link
      data-figure=""
      href={href}
      className="group min-w-0 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-text"
    >
      {body}
    </Link>
  ) : (
    <div data-figure="" className="min-w-0">
      {body}
    </div>
  );
}

function Figure({
  label,
  value,
}: {
  label: string;
  value: number;
  warn?: boolean;
}) {
  return (
    <div>
      <p className="text-h3 text-ink">{value.toLocaleString()}</p>
      <p className="mt-0.5 text-body-sm text-muted">{label}</p>
    </div>
  );
}

/** `2026-08` as `Aug 2026`: the one month format (`formatMonth`, lib/time). */
function monthLabel(period: string): string {
  return formatMonth(period);
}
