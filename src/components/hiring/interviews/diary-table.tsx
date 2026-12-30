"use client";

import { useRouter } from "next/navigation";
import {
  LEDGER_TABLE,
  RowActions,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
  rowClick,
  type RowActionItem,
  type StatusTone,
} from "@/components/ui";
import { INTERVIEW_KIND_LABEL } from "@/lib/api/recruitment";
import { cn } from "@/lib/cn";
import type { InterviewView } from "@/lib/hiring/interviews/model";
import { stillToCome } from "@/lib/hiring/interviews/due";
import { useInterviewsGateway } from "@/lib/hiring/interviews/use-interviews";
import { useOrgTimezone } from "@/lib/store/session";
import {
  dayIn,
  formatDateShort,
  formatTime,
  formatWeekdayTime,
  zoneLabel,
} from "@/lib/time";
import { useCalendarItems } from "./calendar-menu";

/**
 * Interviews as rows: who, when, what kind, and the one thing to do next.
 *
 * Every list of interviews is this table, so the company's list and somebody's own read
 * the same way. The whole row opens the candidate; the name is the keyboard's way in.
 */

const DAY = 86_400_000;

/** "Today, 10:00", "Tomorrow, 10:00", "Thu 24 Dec, 10:00". */
export function whenWords(iso: string, timeZone: string, now: string): string {
  const day = dayIn(iso, timeZone);
  const time = formatTime(iso, timeZone);
  if (day && day === dayIn(now, timeZone)) return `Today, ${time}`;
  const tomorrow = new Date(Date.parse(now) + DAY);
  if (day && day === dayIn(tomorrow, timeZone)) return `Tomorrow, ${time}`;
  return formatWeekdayTime(iso, timeZone);
}

export type InterviewRow = {
  view: InterviewView;
  href: string;
  /** Where it stands, on the lists that need it said. */
  status?: [StatusTone, string];
  /** The one button. */
  action?: React.ReactNode;
  /** The rest, after the calendar. */
  menu?: RowActionItem[];
};

export function DiaryTable({
  caption,
  rows,
  who,
  over = false,
}: {
  caption: string;
  rows: readonly InterviewRow[];
  /** Whose calendar copy it is: a panelist's holds only what the API gives a panelist. */
  who: "staff" | "panelist";
  /** They have happened, or never will: the year matters and the place does not. */
  over?: boolean;
}) {
  const statuses = rows.some((row) => row.status);
  const acts = rows.some(
    (row) => row.action || row.menu?.length || row.view.status === "SCHEDULED",
  );
  return (
    <TableWrap caption={caption} className={LEDGER_TABLE}>
      <THead>
        <TH>Person</TH>
        <TH className="max-sm:hidden">When</TH>
        <TH className="max-md:hidden">Interview</TH>
        {!over && <TH className="max-lg:hidden">Where</TH>}
        {statuses && <TH className={over ? "" : "max-sm:hidden"}>Status</TH>}
        {acts && (
          <TH>
            <span className="sr-only">Next step</span>
          </TH>
        )}
      </THead>
      <TBody>
        {rows.map((row) => (
          <Row
            key={row.view.id}
            row={row}
            who={who}
            over={over}
            statuses={statuses}
            acts={acts}
          />
        ))}
      </TBody>
    </TableWrap>
  );
}

function Row({
  row,
  who,
  over,
  statuses,
  acts,
}: {
  row: InterviewRow;
  who: "staff" | "panelist";
  over: boolean;
  statuses: boolean;
  acts: boolean;
}) {
  const { view, href } = row;
  const router = useRouter();
  const gateway = useInterviewsGateway();
  const company = useOrgTimezone();
  const calendar = useCalendarItems({
    interview: view,
    who,
    getFile: () => gateway.calendarFile(view, who),
  });
  /* An interview is read on the clock it was booked on, and says so when that is
     not the company's own. */
  const zone = view.timeZone ?? company;
  const when = over
    ? `${formatDateShort(view.scheduledFor, zone)}, ${formatTime(view.scheduledFor, zone)}`
    : whenWords(view.scheduledFor, zone, gateway.now());
  const about = [
    `${String(view.durationMins)} mins`,
    zone === company ? null : zoneLabel(zone),
  ]
    .filter(Boolean)
    .join(" · ");
  const kind = INTERVIEW_KIND_LABEL[view.kind];
  const [tone, word] = row.status ?? ["quiet", ""];

  return (
    <TR interactive onClick={rowClick(() => router.push(href))}>
      <TDPrimary
        avatar={view.candidateName}
        avatarTone="accent"
        title={
          <TextLink href={href} className="text-ink">
            {view.candidateName}
          </TextLink>
        }
        subtitle={
          <>
            {view.role}
            {/* The columns after this one are not on a phone. */}
            <span className="tabular block sm:hidden">
              {[when, kind, over ? null : view.location]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {!over && row.status && (
              <StatusLine tone={tone} className="mt-1 sm:hidden">
                {word}
              </StatusLine>
            )}
          </>
        }
      />
      <TD className="tabular max-sm:hidden">
        <span className="block whitespace-nowrap text-ink">{when}</span>
        <span className="block text-meta text-muted">{about}</span>
      </TD>
      <TD className="max-md:hidden">{kind}</TD>
      {!over && (
        <TD className="max-w-56 max-lg:hidden">
          <span className="line-clamp-2">
            {[view.location, view.joinUrl ? "Video call" : null]
              .filter(Boolean)
              .join(", ")}
          </span>
        </TD>
      )}
      {statuses && (
        <TD className={cn(!over && "max-sm:hidden")}>
          {row.status && <StatusLine tone={tone}>{word}</StatusLine>}
        </TD>
      )}
      {acts && (
        <TD align="right">
          {/* Stacked on a phone, so the button and the menu both fit beside a name. */}
          <span className="flex items-center justify-end gap-1 max-sm:flex-col max-sm:items-end">
            {row.action}
            <RowActions
              label={`More for ${view.candidateName}`}
              items={[
                ...(stillToCome(view, Date.parse(gateway.now()))
                  ? calendar
                  : []),
                "separator",
                ...(row.menu ?? []),
              ]}
            />
          </span>
        </TD>
      )}
    </TR>
  );
}
