"use client";

import { useState } from "react";
import { UserRound } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { passwordAccepted } from "@/lib/api/account";
import { PasswordField } from "@/components/portal/password-field";
import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  LoadFailure,
  LoadState,
  Modal,
  Money,
  ProgressMeter,
  Skeleton,
  Tabs,
  useToast,
} from "@/components/ui";
import { LedgerSection, StatusLine } from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useSession } from "@/lib/store/session";
import { useEmployee, useEmployeeMutations } from "@/lib/store/employees-api";
import { PayrollStatusCard } from "@/components/people/payroll-status-card";
import { useEmployeeLeaveBalances } from "@/lib/store/leave-api";
import { useFeatures } from "@/lib/store/features";
import { MyLoans } from "@/app/(app)/payroll/loans";
import { MyRota } from "@/app/(app)/people/shifts";
import { MyAssets } from "@/app/(app)/people/assets";
import { Resign } from "@/app/(app)/people/offboarding";
import { EditPhoto } from "@/components/people/edit-photo";
import { LettersFromHr } from "@/app/(app)/people/queries/entries";
import { ConductPanel } from "@/app/(app)/people/[id]/conduct";
import { EmploymentHistoryPanel } from "@/app/(app)/people/[id]/employment-history";
import { TYPE_LABELS, enumKey } from "@/app/(app)/people/[id]/record";
import { fullName, payrollGapsFor, type Employee } from "@/lib/types";
import { formatDay } from "@/lib/time";
import { self } from "@/lib/api/self";
import { PROFILE_TABS, isProfileTab, type ProfileTab } from "./tabs";
import { HealthCoverCard } from "./health-cover-card";
import { MyDetails } from "./my-details";
import { ProfileSentBack } from "./profile-sent-back";
import { TextMessagesCard } from "./text-messages-card";

/**
 * The employee's own screen.
 *
 * ## Why this exists
 *
 * Until now there was no route an ordinary member of staff could call theirs.
 * Every screen in the product was built for somebody administering other
 * people, which meant a company could not roll ApproveHR out past its HR team —
 * and the incumbent has had `/profile` since the beginning.
 *
 * ## What belongs here, and what does not
 *
 * The dividing line is **who owns the fact**, not who can type it.
 *
 * - Things the *person* owns — phone number, next of kin, bank account — are
 *   editable here. They are the authority on their own phone number, and making
 *   them email HR to change it is how the directory rots.
 * - Things the *company* owns — job title, salary, start date, department — are
 *   shown and not editable. Not because staff cannot be trusted, but because
 *   changing them is an employment decision with a paper trail somewhere else.
 *   Showing them read-only is still valuable: most people cannot tell you their
 *   own employee number, and every payroll query starts with it.
 *
 * Bank details are editable and are treated as the sensitive case they are —
 * see `BankPanel` below.
 *
 * ## Tabs, not one scroll — `PARITY.md` Rule 5
 *
 * This screen used to be nine unconditional siblings in one column: identity, a
 * payroll warning, contact, bank, pay, time off, security, rota, loans,
 * equipment, resignation and employment facts, each answering a different
 * question, with a **destructive resignation form sitting inline** between the
 * kit somebody holds and a read-only table. Rule 5 says a screen answers one
 * question and the rest goes behind a reveal.
 *
 * Four questions to begin with, so four tabs rather than eight disclosures —
 * a reveal per section is the same nine-item scroll with nine clicks added,
 * and `pay-setup` is the model here: large panels, one at a time. Two more
 * joined later (`conduct`, `history`) once `/people/[id]` — the page that
 * used to answer them for your own record too — started redirecting your
 * own id straight back to this one instead of rendering a second, competing
 * view of the same person; see `./tabs.ts`'s own header for why those two
 * specifically. The ids and their order live in `./tabs.ts`, which the
 * server page also reads.
 *
 * **The tabs carry no counts.** `Tabs` takes one, and every count worth showing
 * here — how many assets, how many loan instalments left — belongs to a store
 * this screen does not read. Absent is not zero, and a confident `0` beside
 * "Things I hold" would be a claim rather than a blank.
 *
 * ## Three things stay outside the tabs, and one is the point of the rule
 *
 * 1. **Identity.** It is the subject of the page, not an answer on it.
 * 2. **The missing-details card.** Rule 5's named failure mode: a reveal must
 *    never hide something that stops a payroll. This is the one thing on the
 *    page that costs the reader money, so it renders above the tabs, always,
 *    and — because tabs now put the fix a click away — it carries a button to
 *    the tab that fixes it rather than leaving somebody to hunt.
 * 3. **An exit already in progress.** `Resign` renders that state as a live card
 *    with a last day and an unfinished checklist on it. It is not outside the
 *    tabs, because it shares one `useMyExit()` with the door that starts an exit
 *    and two instances of that hook would fire two requests and drift — but it
 *    is on `details`, which is the **default** tab, so it is on screen before
 *    anybody clicks anything. Do not reorder the tabs without moving it.
 *
 * Resignation itself is behind a deliberate step now, twice over: a closed
 * `Disclosure` at the foot of `details`, then the modal that was always there.
 */
export function ProfileScreen({ initialTab }: { initialTab: ProfileTab }) {
  const { isLoading, isSignedIn, employeeId, mode, signOut } = useSession();
  /**
   * The record itself, not `useSession().employee`.
   *
   * That field is documented as "for a name and a job title" — connected, it
   * resolves the session's `employeeId` (a real database id) against the demo
   * seed array, whose ids never match, so it was silently `undefined` for
   * every connected user and this whole screen rendered "No employee record"
   * for people who plainly have one. `useEmployee` is the same dual-mode,
   * properly-fetched hook `/people/[id]` already uses.
   */
  const record = useEmployee(employeeId ?? "");
  const employee = record.employee;
  const mutations = useEmployeeMutations();
  /* A staff loan card only belongs here for a company that lends to staff, and
     a rota only for a company that runs one — the same flags that decide
     whether Loans and Shifts are in the nav at all. */
  const { loans: loansEnabled, shifts: shiftsEnabled } = useFeatures();
  const [tab, setTab] = useState<ProfileTab>(initialTab);

  const change = (next: string) => {
    if (!isProfileTab(next)) return;
    setTab(next);
    /* Shareable without a navigation. `replaceState` keeps the back button
       pointing at wherever the reader came from rather than at the tab they
       looked at three seconds ago. */
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  };

  if (isLoading || record.loading) {
    return (
      <>
        <PageHeader title="My profile" />
        <PageBody>
          <LoadState
            loading
            error={null}
            subject="your profile"
            skeleton="detail"
          >
            {null}
          </LoadState>
        </PageBody>
      </>
    );
  }

  /* A request that failed is not an account with no employee record. The page
     used to fall through to "No employee record: this account is not linked to
     anyone on the payroll" — a claim about the company's records that nobody had
     checked — beside a button to go home. */
  if (record.error) {
    return (
      <>
        <PageHeader title="My profile" />
        <PageBody>
          <LoadFailure
            subject="your profile"
            error={record.error}
            onRetry={record.reload}
          />
        </PageBody>
      </>
    );
  }

  /* The gate in front of the app means this is close to unreachable, but a
     signed-out render of a screen about "you" must not invent a you. */
  if (!isSignedIn || !employee || !employeeId) {
    return (
      <>
        <PageHeader title="My profile" />
        <PageBody>
          <EmptyState
            plain
            icon={<UserRound aria-hidden="true" />}
            title="No employee record"
            description="This account is not linked to anyone on the payroll."
            action={<ButtonLink href="/dashboard">Go to home</ButtonLink>}
          />
        </PageBody>
      </>
    );
  }

  const name = fullName(employee);
  /* Only what stops their pay. A tax or pension number nobody has added yet
     says so on the Pay tab, where it is. */
  const blocking = payrollGapsFor(employee).filter((gap) => gap.blocking);
  const canFix = !employee.bankAccount;

  return (
    <>
      <PageHeader
        portrait={<EditPhoto employeeId={employee.id} name={name} own />}
        title={name}
        meta={
          DEMO_ENABLED &&
          mode === "offline" && (
            <Badge tone="warning" size="sm">
              Demo · this browser only
            </Badge>
          )
        }
        subline={
          <>
            {employee.jobTitle && <span>{employee.jobTitle}</span>}
            {employee.department && <span>{employee.department}</span>}
            <span className="tabular">{employee.employeeNo}</span>
            {employee.startDate && (
              <span>Started {formatDay(employee.startDate)}</span>
            )}
          </>
        }
      />

      <PageBody className="flex flex-col gap-8">
        {/* Outside the tabs: nothing that stops somebody being paid may be
            behind a click. */}
        {blocking.length > 0 && !(tab === "pay" && canFix) && (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <StatusLine tone="waiting" className="whitespace-normal">
              {canFix
                ? "Add your bank account so you can be paid"
                : `Your people team still has to add your ${blocking
                    .map((gap) => gap.label.toLowerCase())
                    .join(" and ")}`}
            </StatusLine>
            {/* The bank account is the only one of these the person can add
                themselves, so the button is only there when it leads somewhere. */}
            {canFix && (
              <Button size="sm" variant="accent" onClick={() => change("pay")}>
                Add bank account
              </Button>
            )}
          </div>
        )}

        {/* Renders nothing unless the company runs queries and one has been
            issued to this person, and never shows a subject line. */}
        <LettersFromHr />
        <ProfileSentBack />

        <Tabs items={TAB_ITEMS} value={tab} onChange={change}>
          {tab === "details" && (
            <div className="flex flex-col gap-10 pt-3">
              {/* `PATCH /employees/me`: some of it saves at once and some goes
                  to be checked. HR's own path needs a permission staff do not
                  hold. */}
              <MyDetails me={employee} only="immediate" />
              <Employment employee={employee} />
              <SignInSection onSignOut={signOut} apiMode={mode === "api"} />
              {/* Renders nothing unless the company has switched the weekly
                  text on, or this person is already opted in and may need to
                  stop it. The number offered is the one on their record. */}
              <TextMessagesCard phone={employee.phone} />
              {/* The employee's own door out, last. It renders nothing when the
                  sign-in has no staff record. */}
              <Resign />
            </div>
          )}

          {tab === "pay" && (
            <div className="flex flex-col gap-10 pt-3">
              <PayFigure grossMonthly={employee.grossMonthly} />
              <MyDetails
                me={employee}
                only="approval"
                openOn={canFix ? "bank" : undefined}
              />
              {/* Renders nothing offline, and nothing on an API that predates
                  it. The API takes the employee from the session. */}
              <HealthCoverCard />
              {/* One component knows what a loan looks like to the person
                  repaying it. */}
              {loansEnabled && <MyLoans />}
              {/* Renders nothing unless this person is not paid through
                  payroll, or the reader may edit records and so may say so. */}
              <PayrollStatusCard
                self
                employee={employee}
                onSave={async (patch) => {
                  await mutations.update(employee.id, patch);
                  record.reload();
                }}
              />
            </div>
          )}

          {tab === "time-off" && (
            <div className="flex flex-col gap-10 pt-3">
              <LeaveLeft employeeId={employeeId} />
              {shiftsEnabled && <MyRota />}
            </div>
          )}

          {/* The same panel `/people/[id]` mounted for anyone with EDIT_RECORDS
              or the record's own subject — this is always the second half of
              that check, and the component already knows it: it derives
              "is this me" from the session itself rather than trusting
              whatever page renders it. Nothing about it changes here. */}
          {tab === "conduct" && <ConductPanel employeeId={employeeId} />}

          {tab === "history" && (
            <EmploymentHistoryPanel employeeId={employeeId} />
          )}

          {/* No feature flag: every company hands somebody a laptop or a phone,
              and the person holding it is the one who has to hand it back.
              `GET /assets/employees/:id` needs no permission for your own id,
              so this renders for everybody. */}
          {tab === "equipment" && <MyAssets />}
        </Tabs>
      </PageBody>
    </>
  );
}

/* -------------------------------------------------------------------------- */

const TAB_LABEL: Record<ProfileTab, string> = {
  details: "Details",
  pay: "Pay",
  "time-off": "Leave",
  conduct: "Conduct",
  history: "History",
  equipment: "Things I hold",
};

const TAB_ITEMS = PROFILE_TABS.map((id) => ({ id, label: TAB_LABEL[id] }));

/* -------------------------------------------------------------------------- */

/** What the company keeps about the job. Read-only here: HR changes these. */
function Employment({ employee }: { employee: Employee }) {
  const rows: [string, string | null][] = [
    ["Job title", employee.jobTitle],
    ["Department", employee.department],
    ["Reports to", employee.managerName ?? null],
    [
      "Employment type",
      TYPE_LABELS[enumKey(employee.employmentType)] ?? employee.employmentType,
    ],
    ["Started", employee.startDate ? formatDay(employee.startDate) : null],
    ["Work location", employee.location],
    ["Tax state", employee.taxState],
  ];
  return (
    <LedgerSection title="Employment">
      <dl className="grid border-t border-line lg:grid-cols-2 lg:gap-x-12">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="flex min-w-0 items-baseline gap-4 border-b border-line py-2.5 text-body-sm"
          >
            <dt className="w-32 shrink-0 text-muted sm:w-40">{label}</dt>
            <dd className="min-w-0 break-words text-ink">
              {value || <span className="text-muted">Not added</span>}
            </dd>
          </div>
        ))}
      </dl>
    </LedgerSection>
  );
}

function PayFigure({ grossMonthly }: { grossMonthly: number | null }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div>
        <p className="text-body-sm text-muted">Gross each month</p>
        <div className="mt-1">
          <Money amount={grossMonthly} size="xl" />
        </div>
      </div>
      <ButtonLink href="/payroll/payslips" variant="outline" size="sm">
        My payslips
      </ButtonLink>
    </div>
  );
}

/** Every balance they have, and the way to use one. */
function LeaveLeft({ employeeId }: { employeeId: string }) {
  const { balances, loading } = useEmployeeLeaveBalances(employeeId);

  return (
    <LedgerSection
      title="Leave left"
      action={
        <ButtonLink href="/people/leave" variant="outline" size="sm">
          Book time off
        </ButtonLink>
      }
    >
      {loading ? (
        <Skeleton className="h-14 w-full" />
      ) : balances.length === 0 ? (
        <p className="border-t border-line py-3 text-body-sm text-muted">
          Nothing set up for you yet
        </p>
      ) : (
        <ul className="grid gap-x-12 gap-y-5 border-t border-line pt-4 sm:grid-cols-2">
          {balances.map((balance) => (
            <li key={balance.leaveType}>
              <ProgressMeter
                label={balance.leaveType}
                value={balance.remaining}
                max={balance.entitled > 0 ? balance.entitled : 1}
                size="sm"
                valueLabel={
                  <>
                    {balance.remaining}
                    <span className="text-muted"> of {balance.entitled}</span>
                  </>
                }
              />
              {balance.pending > 0 && (
                <p className="mt-1 text-meta text-muted">
                  {balance.pending} waiting for approval
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </LedgerSection>
  );
}

/**
 * Changing the password, and ending every other sign-in.
 *
 * Both sign this browser out too, because the API ends every session: leaving
 * the page up would show somebody a screen whose every request is refused.
 */
function SignInSection({
  onSignOut,
  apiMode,
}: {
  onSignOut: () => Promise<void>;
  apiMode: boolean;
}) {
  const toast = useToast();
  const [changing, setChanging] = useState(false);
  const [ending, setEnding] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function signOutEverywhere() {
    setEnding(true);
    setRefused(null);
    try {
      await self.signOutEverywhere();
      toast.push({ title: "Signed out on every device", tone: "success" });
      await onSignOut();
    } catch {
      setRefused("That did not go through. Try again.");
    } finally {
      setEnding(false);
    }
  }

  /* The demo has no password to change and no sessions to end, and offering
     either would be a lie. */
  if (!apiMode) return null;

  return (
    <LedgerSection title="Signing in">
      <ul className="divide-y divide-line border-y border-line">
        <li className="flex items-center justify-between gap-6 py-3 text-body-sm">
          <span className="text-ink">Password</span>
          <Button size="sm" variant="outline" onClick={() => setChanging(true)}>
            Change password
          </Button>
        </li>
        <li className="flex items-center justify-between gap-6 py-3 text-body-sm">
          <span className="text-ink">Lost a phone or laptop?</span>
          <Button
            size="sm"
            variant="outline"
            loading={ending}
            onClick={() => void signOutEverywhere()}
          >
            Sign out everywhere
          </Button>
        </li>
      </ul>
      {refused && (
        <p role="alert" className="mt-3 text-body-sm text-ink">
          {refused}
        </p>
      )}
      <ChangePassword
        open={changing}
        onClose={() => setChanging(false)}
        onChanged={async () => {
          toast.push({
            title: "Password changed. Sign in with the new one",
            tone: "success",
          });
          await onSignOut();
        }}
      />
    </LedgerSection>
  );
}

function ChangePassword({
  open,
  onClose,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const ready = current !== "" && passwordAccepted(next);

  const close = () => {
    setCurrent("");
    setNext("");
    setError(null);
    onClose();
  };

  async function submit() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await self.changePassword(current, next);
      await onChanged();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught
          : new ApiError(0, "unknown", "Something went wrong. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Change password"
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={!ready}
            onClick={() => void submit()}
          >
            Change password
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <PasswordField
          label="Current password"
          autoComplete="current-password"
          showRules={false}
          value={current}
          onChange={setCurrent}
          error={error?.messageFor("currentPassword")}
        />
        <PasswordField
          label="New password"
          autoComplete="new-password"
          value={next}
          onChange={setNext}
          error={error?.messageFor("newPassword")}
          onEnter={() => void submit()}
        />
        {/* A wrong current password carries no field at all, so it is said here. */}
        {error && error.fieldErrors.length === 0 && (
          <p role="alert" className="text-body-sm text-ink">
            {error.message}
          </p>
        )}
      </div>
    </Modal>
  );
}
