"use client";

import { useState } from "react";
import { Users } from "lucide-react";
import {
  Drawer,
  EmptyState,
  Fact,
  Facts,
  LedgerSection,
  LoadState,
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
} from "@/components/ui";
import type { ApiTeamMember } from "@/lib/api/team";
import { leaveLabel } from "@/lib/leave-label";
import { useMyTeam } from "@/lib/store/team";
import { formatDay, formatDayRange } from "@/lib/time";

/**
 * My team (U22, SELF-6, HR-13).
 *
 * A line manager could not open a report's record, because a full record
 * carries pay and bank details, and had no page for the people they lead. This
 * is that page, from the pay-free GET /employees/team: who they are, how to
 * reach them, and their leave. Nothing about pay is asked for or shown.
 */
export function MyTeamScreen() {
  const team = useMyTeam();
  const [open, setOpen] = useState<ApiTeamMember | null>(null);

  if (!team.available) {
    return (
      <EmptyState
        plain
        icon={<Users aria-hidden="true" />}
        title="My team needs the server"
        description="Your team is read from the server, and there is none here."
      />
    );
  }

  return (
    <LoadState
      loading={team.loading}
      error={team.error}
      subject="your team"
      missingMeans="module"
      onRetry={team.reload}
      skeleton="list"
    >
      {team.data && team.data.length === 0 ? (
        <EmptyState
          icon={<Users aria-hidden="true" />}
          title="Nobody reports to you"
          description="The people who report to you, and anybody in a department you head, are listed here."
        />
      ) : (
        <TableWrap caption="The people you lead, with their department and leave">
          <THead>
            <TH>Name</TH>
            <TH className="hidden md:table-cell">Department</TH>
            <TH>Away</TH>
            <TH align="right">Annual leave left</TH>
          </THead>
          <TBody>
            {(team.data ?? []).map((person) => (
              <TR key={person.id} onClick={rowClick(() => setOpen(person))}>
                <TDPrimary
                  avatar={person.name}
                  personId={person.id}
                  title={
                    <button
                      type="button"
                      onClick={() => setOpen(person)}
                      className="cursor-pointer text-left underline-offset-4 hover:underline"
                    >
                      {person.name}
                    </button>
                  }
                  {...(person.jobTitle ? { subtitle: person.jobTitle } : {})}
                />
                <TD className="hidden md:table-cell">
                  {person.department?.name ?? "—"}
                </TD>
                <TD>
                  <Away person={person} />
                </TD>
                <TD align="right">
                  <LeaveLeft person={person} />
                </TD>
              </TR>
            ))}
          </TBody>
        </TableWrap>
      )}
      <Drawer
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open?.name ?? ""}
        {...(open?.jobTitle ? { description: open.jobTitle } : {})}
      >
        {open && <MemberDetails person={open} />}
      </Drawer>
    </LoadState>
  );
}

const days = (n: number) => `${String(n)} ${n === 1 ? "day" : "days"}`;

/** "12 of 20 days", or only what is left where the allowance is not known. */
const left = (balance: ApiTeamMember["leaveBalances"][number]) =>
  balance.entitled === undefined
    ? days(balance.remaining)
    : `${String(balance.remaining)} of ${days(balance.entitled)}`;

/** Off now, or the next approved days off. Blank for somebody with none booked. */
function Away({ person }: { person: ApiTeamMember }) {
  const next = person.upcomingLeave[0];
  if (person.onLeaveToday)
    return (
      <StatusLine tone="waiting">
        {next
          ? `Until ${formatDay(next.endDate.slice(0, 10))}`
          : "On leave today"}
      </StatusLine>
    );
  if (!next) return null;
  return (
    <span className="text-body-sm text-muted">
      {formatDayRange(next.startDate.slice(0, 10), next.endDate.slice(0, 10))}
    </span>
  );
}

function LeaveLeft({ person }: { person: ApiTeamMember }) {
  const annual = person.leaveBalances.find((b) => /annual/i.test(b.leaveType));
  return (
    <span className="tabular flex flex-col items-end gap-0.5">
      {annual && <span className="text-ink">{left(annual)}</span>}
      {!annual && "—"}
    </span>
  );
}

function MemberDetails({ person }: { person: ApiTeamMember }) {
  const date = (iso: string | null) =>
    iso ? formatDay(iso.slice(0, 10)) : null;
  const rows: [string, React.ReactNode][] = [
    [
      "Email",
      person.email && (
        <TextLink key="email" href={`mailto:${person.email}`}>
          {person.email}
        </TextLink>
      ),
    ],
    [
      "Phone",
      person.phone && (
        <TextLink key="phone" href={`tel:${person.phone}`}>
          {person.phone}
        </TextLink>
      ),
    ],
    ["Staff number", person.employeeNo],
    ["Department", person.department?.name],
    ["Reports to", person.manager?.name],
    ["Location", person.workLocation?.name],
    ["Started", date(person.startDate)],
    ["Probation ends", date(person.probationEndsAt)],
    ["Leaving", date(person.endDate)],
  ];
  return (
    <div className="flex flex-col gap-8">
      {person.onLeaveToday && (
        <StatusLine tone="waiting">On leave today</StatusLine>
      )}
      <Facts>
        {rows
          .filter(([, value]) => Boolean(value))
          .map(([label, value]) => (
            <Fact key={label} label={label}>
              {value}
            </Fact>
          ))}
      </Facts>
      {person.leaveBalances.length > 0 && (
        <LedgerSection title="Leave left">
          <Facts>
            {person.leaveBalances.map((balance) => (
              <Fact
                key={balance.leaveType}
                label={leaveLabel(balance.leaveType)}
              >
                {left(balance)}
              </Fact>
            ))}
          </Facts>
        </LedgerSection>
      )}
      {person.upcomingLeave.length > 0 && (
        <LedgerSection title="Coming up">
          <Facts>
            {person.upcomingLeave.map((leave) => (
              <Fact
                key={`${leave.startDate}-${leave.endDate}`}
                label={leave.leaveType ? leaveLabel(leave.leaveType) : "Leave"}
              >
                {leave.startDate === leave.endDate
                  ? date(leave.startDate)
                  : `${date(leave.startDate) ?? ""} to ${date(leave.endDate) ?? ""}`}
              </Fact>
            ))}
          </Facts>
        </LedgerSection>
      )}
    </div>
  );
}
