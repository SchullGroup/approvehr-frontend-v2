"use client";

import { useState } from "react";
import { Ban, DoorOpen, Undo2, UserRound } from "lucide-react";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  Fact,
  Facts,
  Field,
  LedgerSection,
  LoadState,
  Modal,
  ProgressMeter,
  RowActions,
  StatusLine,
  Tabs,
  TextLink,
  Textarea,
  useToast,
} from "@/components/ui";
import type { TabItem } from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { LinkedQueryLine } from "@/components/queries/linked-query";
import { ApiError } from "@/lib/api/client";
import {
  formatKobo,
  shortNoticeLine,
  type ApiExitFinalPay,
  type ApiExitTask,
} from "@/lib/api/offboarding";
import { useCan } from "@/lib/permissions";
import { useEquipment } from "@/lib/store/assets";
import { useExit } from "@/lib/store/offboarding";
import { useSession } from "@/lib/store/session";
import { useUrlTab } from "@/hooks/use-url-tab";
import { shortDate } from "@/lib/today";
import { statusDot } from "../status-tone";
import { Checklist } from "./checklist";
import { InterviewPanel } from "./interview-panel";
import { EXIT_TABS, type ExitTabId } from "./tabs";

/**
 * One exit. The page leads with the one thing that has to happen next, as its
 * main button, and the checklist is the page: nobody opens this to re-read a
 * last working day they already know. Every other act is in the menu.
 *
 * "Close this exit" is offered once nothing mandatory is open; until then the
 * line under the name says what is. `GET /readiness` and `POST /complete` run
 * one calculation, so the button and the API's refusal cannot disagree.
 */
export function ExitDetailScreen({
  id,
  initialTab = "checklist",
}: {
  id: string;
  initialTab?: ExitTabId;
}) {
  const [tab, changeTab] = useUrlTab<ExitTabId>(initialTab, EXIT_TABS);
  const exitState = useExit(id);
  const { exit, readiness } = exitState;
  const { employeeId, displayName } = useSession();
  const toast = useToast();

  const isHr = useCan("EDIT_RECORDS");
  /* Company-wide, or the narrower door: `APPROVE_LEAVE` plus actually being
     this person's own manager — the API checks the identical pair (see
     `mayReleaseAsManager` in offboarding/service.ts) and this mirrors it
     rather than gating only on the blanket permission, which used to leave an
     ordinary line manager reading "Femi Lead has to release them" about
     themselves with no button to press. */
  const holdsApproveLeaveAll = useCan("APPROVE_LEAVE_ALL");
  const holdsApproveLeave = useCan("APPROVE_LEAVE");
  const canApproveAsManager =
    holdsApproveLeaveAll ||
    (holdsApproveLeave && exit?.manager?.id === employeeId);

  const [closing, setClosing] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [busy, setBusy] = useState(false);

  /* Returning a laptop is the equipment register's operation, not this module's
     — two modules writing the same rows is how a register grows two truths. The
     button lives here because this is where somebody is standing when the laptop
     lands on the desk. `enabled: false` because nothing on this screen needs the
     register's list, only its one write. */
  const equipment = useEquipment({}, false);

  if (exitState.loading) {
    return (
      <>
        <PageHeader
          title="Exit"
          breadcrumb={[
            { href: "/people/offboarding", label: "Exit management" },
          ]}
        />
        <PageBody>
          <LoadState loading error={null} subject="this exit" skeleton="detail">
            {null}
          </LoadState>
        </PageBody>
      </>
    );
  }

  /* A hidden exit answers 404 rather than 403, deliberately — a 403 would
     confirm that somebody's exit exists. So this says one thing for both
     cases and does not speculate about which. */
  if (!exit || !readiness) {
    return (
      <>
        <PageHeader
          title="Exit"
          breadcrumb={[
            { href: "/people/offboarding", label: "Exit management" },
          ]}
        />
        <PageBody>
          <EmptyState
            plain
            icon={<DoorOpen aria-hidden="true" />}
            title="We could not find that exit"
            action={
              <ButtonLink
                href="/people/offboarding"
                variant="outline"
                size="sm"
              >
                See every exit
              </ButtonLink>
            }
          />
        </PageBody>
      </>
    );
  }

  const firstName = exit.employee.name.split(" ")[0] ?? exit.employee.name;
  const shortNotice = shortNoticeLine(exit);
  const closed =
    exit.status === "COMPLETED" ||
    exit.status === "DECLINED" ||
    exit.status === "CANCELLED";

  const leaving = employeeId != null && exit.employee.id === employeeId;
  /* Who may tick a line off: HR anything, and otherwise your report's, one given to
     you, or on your own way out your own lines and what you hand back. The same rule
     the API applies, so nothing is offered that would be refused. */
  const canTick = (task: ApiExitTask): boolean => {
    if (isHr) return true;
    if (!employeeId) return false;
    return (
      task.assigneeId === employeeId ||
      exit.manager?.id === employeeId ||
      (leaving && (task.kind === "EQUIPMENT" || /^employee$/i.test(task.owner)))
    );
  };

  /**
   * A hint, not the control.
   *
   * The API stamps the *account* that ticked a line and returns only its name,
   * so a name is all there is to compare. It is used to grey the second
   * checkbox rather than to enforce anything — the server refuses the same
   * combination whatever this says.
   */
  const completedByMe = (task: ApiExitTask): boolean =>
    task.completedByName !== null &&
    displayName !== null &&
    task.completedByName === displayName;

  /** `success` is null where the page itself shows what happened. */
  async function run(action: () => Promise<unknown>, success: string | null) {
    setBusy(true);
    try {
      await action();
      if (success) toast.push({ title: success, tone: "success" });
      return true;
    } catch (error) {
      toast.push({
        title: "That did not work",
        tone: "danger",
        detail:
          error instanceof ApiError
            ? error.message
            : "Something went wrong. Try again.",
      });
      return false;
    } finally {
      setBusy(false);
    }
  }

  const held = readiness.assetsStillHeld.filter(
    (asset) => asset.returnRequired,
  );

  /* Their own notice, theirs to take back. HR may cancel anybody's; the API
     enforces both and this only decides which button to offer. */
  const mine = employeeId !== null && exit.employee.id === employeeId;
  /* Only the person withdraws their own request. HR and the manager end an
     exit with Close or Cancel; three ways to end one side by side, with no
     word on how they differ, was the complaint (U48). */
  const canWithdraw = !closed && mine;

  /* The pay tab is there when it has something on it: an API that predates
     `finalPay` and nothing on the register leaves it with nothing to say, and an
     empty tab is a tab that teaches people not to open the others. */
  const hasPay = readiness.finalPay !== undefined || held.length > 0;
  const tabItems: TabItem[] = [
    { id: "checklist", label: "Checklist" },
    ...(hasPay ? [{ id: "pay", label: "Final pay and equipment" }] : []),
    { id: "details", label: isHr ? "Details and interview" : "Details" },
  ];
  /* A `?tab=` for a tab that is not there falls back to the checklist. */
  const shown = tabItems.some((item) => item.id === tab) ? tab : "checklist";

  /* Said in the page once it is over: what happened, and why if anybody said. */
  const ending =
    exit.status === "DECLINED"
      ? (exit.declinedReason ?? "This exit did not go ahead.")
      : exit.status === "CANCELLED"
        ? `${exit.declinedReason ?? "The request was withdrawn."} ${firstName} is still on the payroll.`
        : exit.status === "COMPLETED"
          ? `${firstName}\u2019s record is archived and they can no longer sign in. Past payslips still work.`
          : null;

  /* The manager's release, which an exit HR started needs as much as one the person
     asked for. It is the manager's own button; for HR it is "Waiting for them", with a
     way to do it in their place that says whose release it was. */
  const awaitingRelease =
    exit.awaitingRelease ?? exit.status === "AWAITING_MANAGER";
  const isTheirManager =
    exit.manager !== null && exit.manager.id === employeeId;
  const maySignForManager =
    awaitingRelease &&
    !mine &&
    !isTheirManager &&
    (isHr || holdsApproveLeaveAll);
  const managerName = exit.manager?.name ?? "their manager";

  /* The one thing to do next, for whoever is looking. */
  const next =
    awaitingRelease && isTheirManager && canApproveAsManager
      ? {
          label: `Release ${firstName}`,
          act: () => void run(exitState.managerApprove, null),
        }
      : exit.status === "AWAITING_HR"
        ? isHr
          ? {
              label: "Approve and start the checklist",
              act: () => void run(exitState.hrApprove, null),
            }
          : null
        : !closed && isHr && readiness.canComplete
          ? { label: "Close this exit", act: () => setClosing(true) }
          : null;

  /* Whoever is not holding the next step is told who is. */
  const waitingFor =
    awaitingRelease && !next
      ? `Waiting for ${managerName} to release ${mine ? "you" : firstName}`
      : exit.status === "AWAITING_HR" && !next
        ? "Waiting for HR to approve"
        : null;

  const { progress } = readiness;
  /* The release has its own line above, or is the reader's own button. */
  const open = readiness.blockers.filter(
    (line) => !(awaitingRelease && /not released/.test(line)),
  );

  return (
    <>
      <PageHeader
        title={exit.employee.name}
        breadcrumb={[{ href: "/people/offboarding", label: "Exit management" }]}
        meta={
          <StatusLine tone={statusDot(exit.status)} strong>
            {exit.statusLabel}
          </StatusLine>
        }
        subline={
          <>
            <span>{exit.kindLabel}</span>
            <span>Last day {shortDate(exit.lastWorkingDay)}</span>
            {/* A fact for whoever decides, only on a resignation that came in
                under what the company asks. Never a reason to refuse. */}
            {shortNotice && <span className="text-ink">{shortNotice}</span>}
          </>
        }
        action={
          <>
            {next && (
              <Button
                variant="accent"
                size="sm"
                loading={busy}
                onClick={next.act}
              >
                {next.label}
              </Button>
            )}
            <RowActions
              label={`More for ${exit.employee.name}`}
              items={[
                {
                  label: "Open their record",
                  icon: <UserRound />,
                  href: `/people/${exit.employee.id}`,
                  available: isHr && !closed,
                },
                "separator",
                {
                  label: "Cancel this exit",
                  icon: <Ban />,
                  tone: "danger",
                  disabled: busy,
                  onSelect: () => setDeclining(true),
                  available: !closed && (isHr || canApproveAsManager),
                },
                {
                  /* Different words for a different fact: this is the person
                     changing their mind, not somebody refusing. */
                  label: "Withdraw exit request",
                  icon: <Undo2 />,
                  disabled: busy,
                  onSelect: () => setWithdrawing(true),
                  available: canWithdraw,
                },
              ]}
            />
          </>
        }
      />

      <PageBody className="flex flex-col gap-8">
        {ending && <p className="text-body-sm text-body">{ending}</p>}

        {!closed && (waitingFor !== null || progress.total > 0) && (
          <div className="flex flex-col gap-2">
            {waitingFor && (
              <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-body-sm text-ink">
                {waitingFor}
                {maySignForManager && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => setReleasing(true)}
                  >
                    Release for them
                  </Button>
                )}
              </p>
            )}
            {progress.total > 0 && exit.status === "IN_PROGRESS" && (
              <ProgressMeter
                className="sm:max-w-md"
                value={progress.percent}
                label={`${progress.done} of ${progress.total} done`}
                showValue={false}
                tone={readiness.canComplete ? "success" : "accent"}
              />
            )}
            {exit.status === "IN_PROGRESS" && open.length > 0 && (
              <p className="text-body-sm text-muted">{blockerLine(open)}</p>
            )}
          </div>
        )}

        <Tabs items={tabItems} value={shown} onChange={changeTab}>
          <div className="flex flex-col gap-10">
            {shown === "checklist" && (
              <>
                <Checklist
                  groups={exit.groups}
                  closed={closed}
                  canTick={canTick}
                  canWriteOff={isHr || !leaving}
                  canVerify={isHr}
                  completedByMe={completedByMe}
                  onUpdate={exitState.updateTask}
                  onVerify={exitState.verifyTask}
                />
              </>
            )}

            {shown === "pay" && (
              <>
                {/* Presence, not falsiness. `finalPay` is new on `GET /readiness`, and a
            screen served against an API that predates it should lose one card
            rather than crash on the leaver's page. */}
                {readiness.finalPay !== undefined && (
                  <FinalPayCard finalPay={readiness.finalPay} />
                )}

                {held.length > 0 && (
                  <LedgerSection
                    title="Equipment to give back"
                    action={
                      <TextLink href="/people/assets" className="text-body-sm">
                        Equipment
                      </TextLink>
                    }
                  >
                    <ul className="divide-y divide-line border-b border-line">
                      {held.map((asset) => (
                        <li
                          key={asset.assignmentId}
                          className="flex flex-wrap items-center gap-3 py-3"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-body-sm font-medium text-ink">
                              {asset.name}
                            </p>
                            <p className="tabular text-meta text-muted">
                              {asset.tag}
                              {asset.valueKobo === null
                                ? ""
                                : ` · ${formatKobo(asset.valueKobo)}`}
                            </p>
                          </div>
                          {/* Written by the assets module. The button is here
                              because this is where the person is standing when
                              the laptop arrives. */}
                          {isHr && !closed && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                void run(async () => {
                                  await equipment.takeBack(asset.assetId, {
                                    outcome: "RETURNED",
                                  });
                                  await exitState.reload();
                                }, `${asset.name} is back`)
                              }
                            >
                              Got it back
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </LedgerSection>
                )}
              </>
            )}

            {shown === "details" && (
              <>
                <div className="grid gap-10 lg:grid-cols-2">
                  <LedgerSection title="The exit">
                    <Facts>
                      <Fact label="Why">{exit.reason ?? "Not recorded"}</Fact>
                      <Fact label="Told us on">
                        {shortDate(exit.noticeGivenOn)}
                      </Fact>
                      <Fact label="Notice">
                        {exit.noticeDays === 1
                          ? "1 day"
                          : `${exit.noticeDays} days`}
                      </Fact>
                      <Fact label="Released by">
                        {exit.managerApprovedByName === null
                          ? "Not yet"
                          : exit.managerApprovedForName
                            ? `${exit.managerApprovedByName}, for ${exit.managerApprovedForName}`
                            : exit.managerApprovedByName}
                      </Fact>
                      <Fact label="Approved by HR">
                        {exit.hrApprovedByName ?? "Not yet"}
                      </Fact>
                      <Fact label="Staff number">
                        {exit.employee.employeeNo}
                      </Fact>
                    </Facts>
                    {/* The query it followed. Sent to HR alone. */}
                    <LinkedQueryLine
                      queryId={exit.queryId}
                      reference={exit.queryReference}
                      className="mt-3 text-body-sm text-muted"
                    />
                  </LedgerSection>

                  {isHr && (
                    <InterviewPanel
                      interview={exit.interview}
                      employeeFirstName={firstName}
                      closed={closed}
                      onSave={exitState.saveInterview}
                    />
                  )}
                </div>
              </>
            )}
          </div>
        </Tabs>
      </PageBody>

      <ConfirmDialog
        open={releasing}
        onClose={() => setReleasing(false)}
        title={`Release ${firstName} for ${managerName}?`}
        confirmLabel={`Release ${firstName}`}
        tone="primary"
        loading={busy}
        onConfirm={() => {
          void (async () => {
            /* Company-wide leave approval may release anybody as it is. HR says it is
               for the manager. */
            const ok = await run(() => exitState.managerApprove(isHr), null);
            if (ok) setReleasing(false);
          })();
        }}
        body="Both names go on the record: yours, and theirs."
      />

      <ConfirmDialog
        open={closing}
        onClose={() => setClosing(false)}
        title={`Close ${firstName}'s exit?`}
        confirmLabel="Close it"
        tone="primary"
        loading={busy}
        onConfirm={() => {
          void (async () => {
            const ok = await run(exitState.complete, "Exit closed");
            if (ok) setClosing(false);
          })();
        }}
        body="Their record is archived and their sign-in is switched off. Past payslips still work."
      />

      {/* No `{withdrawing && (...)}` gate: `Modal` below decides whether to
          render from its own `open` state, so this stays mounted and keeps
          passing the real boolean through. `firstName`, `mine` and `busy` are
          all available regardless of `withdrawing`, so nothing here depends on
          the gate that used to exist. */}
      <WithdrawDialog
        open={withdrawing}
        firstName={firstName}
        mine={mine}
        busy={busy}
        onClose={() => setWithdrawing(false)}
        onWithdraw={async (reason) => {
          const ok = await run(
            () => exitState.withdraw(reason || undefined),
            mine
              ? "Your exit request has been withdrawn"
              : `${firstName}'s exit request has been withdrawn`,
          );
          if (ok) setWithdrawing(false);
        }}
      />

      <DeclineDialog
        open={declining}
        firstName={firstName}
        busy={busy}
        onClose={() => setDeclining(false)}
        onDecline={async (reason) => {
          const ok = await run(
            () => exitState.decline(reason),
            "Recorded, and they have been told",
          );
          if (ok) setDeclining(false);
        }}
      />
    </>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * The one short line under the disabled button.
 *
 * `blockers` come off the wire already written as plain lines, so this only
 * names the first and counts the rest. Listing all eight would be the paragraph
 * this product refuses to write, and the full list is already on screen: it is
 * the unticked boxes on the checklist below.
 */
function blockerLine(blockers: string[]): string {
  const [first, ...rest] = blockers.map((line) => line.replace(/\.$/, ""));
  if (!first) return "";
  return rest.length === 0
    ? `Still open: ${first}`
    : `Still open: ${first}, and ${rest.length} more`;
}

/* -------------------------------------------------------------------------- */

function DeclineDialog({
  open,
  firstName,
  busy,
  onClose,
  onDecline,
}: {
  open: boolean;
  firstName: string;
  busy: boolean;
  onClose: () => void;
  onDecline: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Cancel this exit"
      description="They stay on, and the checklist stops."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Keep the exit
          </Button>
          <Button
            variant="danger"
            disabled={reason.trim().length < 3 || busy}
            onClick={() => void onDecline(reason.trim())}
          >
            {busy ? "Saving…" : "Cancel this exit"}
          </Button>
        </div>
      }
    >
      <Field label={`Why, so ${firstName} can be told`} required>
        <Textarea
          rows={3}
          value={reason}
          autoFocus
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Agreed to stay on for another six months."
        />
      </Field>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * Final pay.
 *
 * ## No total, on purpose
 *
 * The final figure belongs to the payroll run — it is the only thing holding the
 * tax schedule, the proration divisor and the reconciliation gate. A "final pay:
 * ₦412,000" on this card would be a second answer somebody has to reconcile
 * against the payslip, and the two would disagree the first time anything
 * changed.
 *
 * So this card is the list of things that *change* that figure and that nobody
 * remembers: money still owed, leave never taken, kit never handed back. Each is
 * a decision for a person, which is why each is stated separately rather than
 * netted off into a number that looks like an answer.
 *
 * The same three facts are raised on the payroll run itself as warnings, from the
 * same calculation — so what somebody reads here and what stops them approving
 * blind are the same sentence.
 *
 * A line with nothing in it is left out rather than shown as zero. In demo mode
 * there is no loan book and no register in the browser, so those two are always
 * empty, and inventing a balance on the one screen whose argument is "the exit
 * reaches payroll" would be the worst possible place to make something up.
 */
function FinalPayCard({ finalPay }: { finalPay: ApiExitFinalPay }) {
  const untaken = finalPay.untakenLeave.reduce((sum, row) => sum + row.days, 0);

  const rows: { label: string; detail?: string }[] = [
    {
      label: `Last day ${shortDate(finalPay.lastWorkingDay)}`,
      detail: "Paid on the payslip that covers this date.",
    },
  ];

  if (finalPay.outstandingLoanKobo > 0) {
    rows.push({
      label: `${formatKobo(finalPay.outstandingLoanKobo)} still owed on a loan`,
      detail: "It comes off their last payslip as far as their pay stretches.",
    });
  }

  if (untaken > 0) {
    rows.push({
      /* Deliberately **not** one summed figure. Adding annual, sick and
         compassionate days together produces a headline number nobody would ever
         pay out — untaken sick leave is not money owed — and a card that states
         it as "29 days not taken" is teaching a non-HR owner something false on
         the screen where they decide what to pay. */
      label: `Leave not taken: ${finalPay.untakenLeave
        .map((row) => `${row.days} ${row.leaveType.toLowerCase()}`)
        .join(", ")}`,
      detail: "Unused annual leave is normally paid out. Sick leave is not.",
    });
  }

  if (finalPay.heldValueKobo > 0) {
    rows.push({
      label: `${formatKobo(finalPay.heldValueKobo)} of equipment still out`,
      detail: "Get it back, or agree a deduction, before the last payslip.",
    });
  }

  return (
    <LedgerSection
      title="Final pay"
      action={
        <StatusLine tone={finalPay.agreed ? "good" : "waiting"}>
          {finalPay.agreed ? "Agreed" : "Not agreed yet"}
        </StatusLine>
      }
    >
      <ul className="divide-y divide-line border-b border-line">
        {rows.map((row) => (
          <li key={row.label} className="py-3">
            <p className="text-body-sm font-medium text-ink">{row.label}</p>
            {row.detail && (
              <p className="mt-0.5 text-body-sm text-muted">{row.detail}</p>
            )}
          </li>
        ))}
      </ul>
    </LedgerSection>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * Taking it back.
 *
 * The reason is optional here and required on "not going ahead", which is
 * deliberate: why somebody left is a field every report comes back to, and why
 * they changed their mind is nobody's business but theirs. Making a person
 * explain themselves to a form before it will let them stay is the wrong tone
 * for the one screen in this flow that is good news.
 */
function WithdrawDialog({
  open,
  firstName,
  mine,
  busy,
  onClose,
  onWithdraw,
}: {
  open: boolean;
  firstName: string;
  /** True when this is the signed-in person's own notice. */
  mine: boolean;
  busy: boolean;
  onClose: () => void;
  onWithdraw: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        mine ? "Withdraw exit request" : `Withdraw ${firstName}'s exit request`
      }
      description={
        mine
          ? "Your checklist stops and nothing is closed. Your manager and HR will be told."
          : `${firstName} stays on the payroll and their checklist stops. Nothing is archived.`
      }
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={busy}
            onClick={() => void onWithdraw(reason.trim())}
          >
            {busy ? "Saving…" : "Withdraw exit request"}
          </Button>
        </div>
      }
    >
      <Field optional label="Anything you want to add">
        <Textarea
          rows={3}
          value={reason}
          autoFocus
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
          placeholder={
            mine ? "We agreed a new role." : "They accepted a counter-offer."
          }
        />
      </Field>
    </Modal>
  );
}
