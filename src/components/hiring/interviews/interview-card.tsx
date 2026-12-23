"use client";

import {
  Button,
  Disclosure,
  RowActions,
  StatusLine,
  type StatusTone,
} from "@/components/ui";
import {
  INTERVIEW_KIND_LABEL,
  type InterviewStatus,
} from "@/lib/api/recruitment";
import type { CalendarFile } from "@/lib/hiring/interviews/gateway";
import type { InterviewView } from "@/lib/hiring/interviews/model";
import { hasStarted } from "@/lib/hiring/interviews/timing";
import { candidateWasInvited } from "@/lib/hiring/interviews/words";
import { formatWeekdayTime, zoneLabel } from "@/lib/time";
import { cn } from "@/lib/cn";
import { CalendarMenu } from "./calendar-menu";
import { InterviewEmails } from "./interview-emails";
import { JoinLink } from "./join-link";

/**
 * One interview, as it stands: when (on the company's clock), where, the link to join,
 * who was invited to score it, the actions that are open to it and the emails asked for.
 *
 * It decides nothing. What a button does is handed in, so the same card serves a
 * connected record and a practice one. The scorecard controls differ between the two
 * (a practice board has none) and arrive as slots.
 */

/** Where an interview stands, in a word and a dot. */
export const INTERVIEW_STATUS: Record<InterviewStatus, [StatusTone, string]> = {
  SCHEDULED: ["moving", "Scheduled"],
  COMPLETED: ["good", "Took place"],
  CANCELLED: ["quiet", "Cancelled"],
  NO_SHOW: ["quiet", "Did not come"],
};

export function InterviewCard({
  interview,
  timeZone,
  canManage,
  busy = false,
  getFile,
  onReschedule,
  onCancel,
  onComplete,
  onNoShow,
  onNotify,
  scorecardActions,
  scorecardPanel,
  reminders,
  now,
  className,
}: {
  interview: InterviewView & { saving?: boolean };
  /**
   * The time now, as an ISO instant (the gateway's). "It took place" is offered
   * only once the interview has started (U91 / PERF-30). Absent offers it, as
   * before.
   */
  now?: string;
  timeZone: string;
  canManage: boolean;
  busy?: boolean;
  getFile: (interview: InterviewView) => Promise<CalendarFile>;
  onReschedule: (interview: InterviewView) => void;
  onCancel: (interview: InterviewView) => void;
  onComplete: (interview: InterviewView) => void;
  onNoShow: (interview: InterviewView) => void;
  /** Offered, for an interview nobody has been invited to, when mail is possible at all. */
  onNotify?: (interview: InterviewView) => void;
  /** What is said about scorecards, and the buttons for them, beside the other actions. */
  scorecardActions?: React.ReactNode;
  /** What was submitted, below the card. Connected records only. */
  scorecardPanel?: React.ReactNode;
  /** The reminders planned and sent for it. */
  reminders?: React.ReactNode;
  className?: string;
}) {
  const scheduled = interview.status === "SCHEDULED";
  /* The clock it was booked on: the company's, unless it was booked on another. */
  const zone = interview.timeZone ?? timeZone;
  const started = now === undefined || hasStarted(interview, Date.parse(now));
  const [tone, word] = INTERVIEW_STATUS[interview.status];
  const unsent = (interview.notices ?? []).filter(
    (notice) => notice.status === "SKIPPED" || notice.status === "FAILED",
  ).length;

  return (
    <li
      className={cn("py-4", className)}
      aria-busy={interview.saving || undefined}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-body-sm font-medium text-ink">
            {INTERVIEW_KIND_LABEL[interview.kind]}
            <StatusLine
              tone={interview.saving ? "quiet" : tone}
              className="font-normal"
            >
              {interview.saving ? "Saving" : word}
            </StatusLine>
          </p>
          <p className="tabular mt-0.5 text-body-sm text-muted">
            {formatWeekdayTime(interview.scheduledFor, zone)} ·{" "}
            {zoneLabel(zone)} · {interview.durationMins} mins
            {interview.location ? ` · ${interview.location}` : ""}
            {interview.stageName ? ` · ${interview.stageName}` : ""}
          </p>
          {interview.panelists.length > 0 && (
            <p className="text-body-sm text-muted">
              With{" "}
              {interview.panelists.map((person, index) => (
                <span key={person.key}>
                  {index > 0 ? ", " : ""}
                  {person.name}
                  {person.submitted ? " (scorecard in)" : " (waiting)"}
                </span>
              ))}
            </p>
          )}
          {scheduled && interview.joinUrl && (
            <div className="mt-1">
              <JoinLink url={interview.joinUrl} />
            </div>
          )}
          {interview.status === "CANCELLED" && interview.cancelReason && (
            <p className="text-body-sm text-muted">
              Why: {interview.cancelReason}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {scorecardActions}
          {scheduled && !started && (
            <CalendarMenu
              interview={interview}
              who="staff"
              copyLink={false}
              getFile={() => getFile(interview)}
            />
          )}
          {scheduled && started && canManage && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => onComplete(interview)}
            >
              It took place
            </Button>
          )}
          {canManage && (
            <RowActions
              label={`More for the ${INTERVIEW_KIND_LABEL[interview.kind].toLowerCase()} interview`}
              items={[
                {
                  label: "Send the invitation",
                  available:
                    scheduled &&
                    onNotify !== undefined &&
                    interview.notices !== null &&
                    !candidateWasInvited(interview.notices),
                  disabled: busy,
                  onSelect: () => onNotify?.(interview),
                },
                {
                  label: "Change the time or place",
                  available: scheduled,
                  disabled: busy,
                  onSelect: () => onReschedule(interview),
                },
                {
                  label: "They did not come",
                  available: scheduled,
                  disabled: busy,
                  onSelect: () => onNoShow(interview),
                },
                "separator",
                {
                  label: "Cancel the interview",
                  tone: "danger",
                  available: scheduled,
                  disabled: busy,
                  onSelect: () => onCancel(interview),
                },
              ]}
            />
          )}
        </div>
      </div>

      {(interview.notices !== null || interview.reminders) && (
        <Disclosure
          title="Emails and reminders"
          meta={
            unsent > 0 && (
              <span className="text-body-sm text-muted">
                {unsent === 1 ? "1 not sent" : `${String(unsent)} not sent`}
              </span>
            )
          }
          region={false}
          keepMounted
          chevron="start"
          className="mt-1 rounded-none border-0"
          buttonClassName="w-auto rounded-sm px-0 py-1.5 hover:bg-transparent"
          panelClassName="flex flex-col gap-4 border-t-0 px-0 pt-1 pb-0 [&[hidden]]:hidden"
        >
          <InterviewEmails notices={interview.notices} timeZone={timeZone} />
          {reminders}
        </Disclosure>
      )}

      {scorecardPanel}
    </li>
  );
}
