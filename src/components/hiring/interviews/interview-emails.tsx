"use client";

import { StatusLine, type StatusTone } from "@/components/ui";
import type { InterviewNotice } from "@/lib/hiring/interviews/model";
import {
  groupNotices,
  inboxLine,
  noticeKindLabel,
  noticeLine,
  type NoticeLine,
} from "@/lib/hiring/interviews/words";
import { formatDateTimeShort } from "@/lib/time";

/** The words' own tones, as the dot beside them. */
export const NOTICE_TONE: Record<NoticeLine["tone"], StatusTone> = {
  success: "good",
  info: "moving",
  warning: "waiting",
  danger: "waiting",
  neutral: "quiet",
};

/**
 * Every message asked of the mail for one interview, and what became of each.
 *
 * Read from what the API holds, never from what this screen asked: a message is "Sent"
 * only when the API says it was, "Queued" while it waits, "Skipped" with the reason
 * when it was not sent, and "Not asked" when the person chose not to send one. Panelists
 * who got the same answer share a row.
 *
 * `notices` is `null` when this server does not say, which reads as nothing drawn: not
 * knowing is never "no email was sent".
 */
export function InterviewEmails({
  notices,
  timeZone,
}: {
  notices: readonly InterviewNotice[] | null;
  timeZone: string;
}) {
  if (notices === null) return null;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-meta font-medium text-muted">
        Emails about this interview
      </p>
      {notices.length === 0 ? (
        <p className="text-body-sm text-muted">No email has been asked for.</p>
      ) : (
        <ul className="divide-y divide-line">
          {groupNotices(notices).map((group) => {
            const line = noticeLine({ ...group, kind: group.kind }, (iso) =>
              formatDateTimeShort(iso, timeZone),
            );
            return (
              <li key={group.key} className="py-2.5 text-body-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span className="text-ink">
                    {noticeKindLabel(group.kind, group.audience)}
                  </span>
                  <StatusLine tone={NOTICE_TONE[line.tone]}>
                    {line.label}
                  </StatusLine>
                </div>
                <p className="text-meta text-muted">
                  {group.recipients.join(", ")}
                </p>
                {line.detail && (
                  <p className="text-meta text-muted">{line.detail}</p>
                )}
                {group.audience === "PANELIST" && inboxLine(group.inApp) && (
                  <p className="text-meta text-muted">
                    {inboxLine(group.inApp)}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
