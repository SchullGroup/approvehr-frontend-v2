"use client";

import { useState } from "react";
import Link from "next/link";
import { DoorOpen, History, ListChecks, UserMinus, Users } from "lucide-react";
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  EmptyState,
  ProgressMeter,
  Skeleton,
  Stat,
  StatGrid,
  Field,
  FilterBar,
  RowActions,
  Select,
  LoadState,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { Can, useCan } from "@/lib/permissions";
import { useExits } from "@/lib/store/offboarding";
import { shortDate } from "@/lib/today";
import { statusTone } from "./status-tone";
import { Resign } from "./resign";
import { StartExitDialog } from "./start-exit";

/**
 * Exit management.
 *
 * One list and one detail page, where the incumbent has
 * `/exit/resignation-requests`, `/exit/clearance-checklist`, `/exit/interviews`
 * and `/exit/reports`. Those are four filings of one fact — somebody is leaving
 * and these things have to happen before they go — and a business owner should
 * not have to learn a filing system to close an employment record.
 *
 * A row is a person, a date, and how far through they are. Everything you can
 * *do* is on the row's own page, because every action needs to know which task
 * it is about.
 */
export function OffboardingScreen() {
  const [view, setView] = useState<"open" | "closed" | "all">("open");
  const [query, setQuery] = useState("");
  const [starting, setStarting] = useState(false);

  const exits = useExits({
    state: view,
    q: query.trim() || undefined,
    pageSize: 50,
  });
  const isHr = useCan("EDIT_RECORDS");

  const leavingSoon = exits.rows.filter(
    (row) => row.status !== "COMPLETED" && row.status !== "DECLINED",
  ).length;
  const waitingOnSomebody = exits.rows.filter(
    (row) => row.status === "AWAITING_MANAGER" || row.status === "AWAITING_HR",
  ).length;

  return (
    <>
      <PageHeader
        title="Exit management"
        meta={
          DEMO_ENABLED && exits.source === "demo" ? (
            <Badge tone="warning" size="sm">
              Demo · this browser only
            </Badge>
          ) : undefined
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {/* Second, and quieter. The checklist is something a company edits
                once if at all — the defaults are seeded so that nobody has to
                open it before processing their first leaver. */}
            <Can permission="MANAGE_SETTINGS">
              <ButtonLink
                href="/people/offboarding/checklist"
                variant="secondary"
                size="sm"
              >
                <ListChecks aria-hidden="true" className="size-4" />
                Exit checklist
              </ButtonLink>
            </Can>
            <Can permission="EDIT_RECORDS">
              <Button
                variant="accent"
                size="sm"
                onClick={() => setStarting(true)}
              >
                <UserMinus aria-hidden="true" className="size-4" />
                Start an exit
              </Button>
            </Can>
            {/* The register's views, one press away: who is leaving now, who has left, and everyone. The same
                choice is in the filter below; it was only ever there, so nobody found the history. */}
            <RowActions
              label="More actions for exit management"
              items={[
                {
                  key: "open",
                  label: "Current exits",
                  icon: <DoorOpen />,
                  onSelect: () => setView("open"),
                },
                {
                  key: "closed",
                  label: "Exit history: people who have left",
                  icon: <History />,
                  onSelect: () => setView("closed"),
                },
                {
                  key: "all",
                  label: "Everyone",
                  icon: <Users />,
                  onSelect: () => setView("all"),
                },
              ]}
            />
          </div>
        }
      />

      <PageBody className="flex flex-col gap-6">
        {/* The reader's own door, for anybody who is not HR. This route is in
            everybody's sidebar now, and an employee who opens it came to hand
            in their notice or to see how theirs is going — the register below
            is HR's view of the company and, for them, is either empty or a
            list of one. `Resign` renders their live exit when there is one and
            the way to start one when there is not, and is open here because
            this is the page they came to. HR does not get it: they have the
            register, and their own notice is on their Profile like anybody's. */}
        {!isHr && <Resign defaultOpen onStarted={exits.reload} />}

        {/* Two numbers, not three. "Working through a checklist" would be
            "Leaving" minus "Waiting on a decision", and a tile that restates
            arithmetic already on screen is padding — three of them is most of a
            phone screen before the actual list.

            Only when there is something to count. "Leaving 0" over an
            employee's own screen is a claim about the company drawn from the
            one row they are allowed to read, which is the absent-is-not-zero
            mistake with a smaller sample; over HR's empty register it is two
            zeroes above the empty state that already says so. */}
        {/* And not before the register has answered, nor after it failed: both
            counts are drawn from `exits.rows`, which is empty in each case. */}
        {view === "open" &&
          !exits.loading &&
          !exits.error &&
          exits.rows.length > 0 && (
            <StatGrid columns={2}>
              <Stat label="Leaving" value={String(leavingSoon)} />
              <Stat
                label="Waiting on a decision"
                value={String(waitingOnSomebody)}
              />
            </StatGrid>
          )}

        {/* "Start an exit" above is the door for a layoff, a contract ending,
            or HR recording something on somebody's behalf — every exit
            somebody else has to decide to raise. A resignation or retirement
            has a second, more common door that does not live here: staff
            raise their own from their own Profile page, with no permission
            needed, and it lands in this same list the moment they send it. A
            reader looking for that door on this screen alone would not find
            it, which is the whole reason this line exists. */}
        {isHr && (
          <p className="text-body-sm text-muted">
            Staff hand in their own notice from their Profile page, or from this
            page when they open it: it shows up here the same way as one you
            start for them.
          </p>
        )}

        {/* The third door. A Departmental Lead can start a resignation or
            retirement for somebody in their own department, but only from
            that person's own record — "Start an exit" above needs
            `EDIT_RECORDS`, which a lead does not necessarily hold, and this
            screen has no button for the narrower permission because
            `canRecordExit` in `people/[id]/record.tsx` depends on which
            department the *specific person on that record* sits in, which
            this list view has no reason to resolve for everyone in it just to
            decide whether to show a button. A line is cheaper than a second
            relationship check, and was the whole gap: a lead who did not
            already know to look on the person's own page had no way to find
            this at all. */}
        <Can permission="START_EXIT_DEPARTMENT">
          <p className="text-body-sm text-muted">
            Heading a department also lets you start a resignation or retirement
            for somebody in it, from their own record page.
          </p>
        </Can>

        <FilterBar
          search={query}
          onSearchChange={setQuery}
          searchPlaceholder="Search name, staff number or reason"
          searchLabel="Search exits"
          applied={
            view === "open"
              ? []
              : [
                  {
                    label: "Show",
                    value: view === "closed" ? "Left the company" : "Everyone",
                    onClear: () => setView("open"),
                  },
                ]
          }
        >
          <Field label="Which exits to show">
            <Select
              value={view}
              onChange={(event) =>
                setView(event.target.value as "open" | "closed" | "all")
              }
            >
              <option value="open">Open</option>
              <option value="closed">Left the company</option>
              <option value="all">Everyone</option>
            </Select>
          </Field>
        </FilterBar>

        {/* The one loading and failure rule. After a failed read this printed
            "Nobody is leaving" under the failure card, which is the one
            sentence about the company that nobody should be told on a guess. */}
        <LoadState
          loading={exits.loading}
          error={exits.error}
          subject="the exits"
          onRetry={exits.reload}
          hasData={exits.rows.length > 0}
          skeleton={
            <Card>
              <CardBody className="flex flex-col gap-3">
                <Skeleton className="h-14" />
                <Skeleton className="h-14" />
                <Skeleton className="h-14" />
              </CardBody>
            </Card>
          }
        >
          {exits.rows.length === 0 ? (
            <Card>
              <EmptyState
                mood={query.trim() ? "search" : "nothing"}
                icon={<DoorOpen aria-hidden="true" />}
                /* "Nobody is leaving" is a statement about the company, and only
                 somebody who can read the whole register may make it. Anybody
                 else is looking at their own exit and their reports', so the
                 honest sentence is about what they can see. */
                title={
                  query.trim()
                    ? "Nobody matches that"
                    : view === "closed"
                      ? "No exits closed yet"
                      : isHr
                        ? "Nobody is leaving"
                        : "No exits to show"
                }
                description={
                  query.trim()
                    ? undefined
                    : view === "closed"
                      ? "Closed exits stay here for the record."
                      : isHr
                        ? "When somebody resigns, retires or their contract ends, they show up here with a checklist."
                        : "Your own exit, and the exits of people who report to you, show up here with a checklist."
                }
                action={
                  isHr && !query.trim() && view !== "closed" ? (
                    <Button variant="accent" onClick={() => setStarting(true)}>
                      Start an exit
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            <Card>
              <CardBody className="flex flex-col gap-2">
                {exits.rows.map((row) => (
                  <Link
                    key={row.id}
                    href={`/people/offboarding/${row.id}`}
                    className="flex flex-wrap items-center gap-4 rounded-md border border-line p-3 transition-colors hover:bg-canvas"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-body-sm font-medium text-ink">
                        {row.employee.name}
                        <Badge tone={statusTone(row.status)} size="sm">
                          {row.statusLabel}
                        </Badge>
                      </p>
                      <p className="mt-0.5 text-body-sm text-muted">
                        {row.employee.jobTitle}
                        {row.employee.departmentName
                          ? ` · ${row.employee.departmentName}`
                          : ""}{" "}
                        · {row.kindLabel}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="text-meta text-faint">Last day</p>
                      <p className="tabular text-body-sm font-medium text-ink">
                        {shortDate(row.lastWorkingDay)}
                      </p>
                    </div>

                    {row.progress.total > 0 && (
                      <ProgressMeter
                        className="w-full sm:w-44"
                        value={row.progress.percent}
                        label={`${row.progress.done} of ${row.progress.total} done`}
                        showValue={false}
                        tone={
                          row.progress.percent === 100 ? "success" : "accent"
                        }
                        size="sm"
                      />
                    )}
                  </Link>
                ))}
              </CardBody>
            </Card>
          )}
        </LoadState>
      </PageBody>

      <StartExitDialog
        open={starting}
        onClose={() => setStarting(false)}
        onStarted={() => {
          setStarting(false);
          exits.reload();
        }}
      />
    </>
  );
}
