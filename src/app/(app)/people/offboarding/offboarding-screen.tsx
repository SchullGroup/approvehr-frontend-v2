"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DoorOpen, ListChecks, UserMinus } from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  FilterBar,
  RowActions,
  LoadState,
  SegmentedControl,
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
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useCan } from "@/lib/permissions";
import { useExits } from "@/lib/store/offboarding";
import { shortDate } from "@/lib/today";
import { statusDot } from "./status-tone";
import { Resign } from "./resign";
import { StartExitDialog } from "./start-exit";

/**
 * Exit management: one list and one page per exit. A row is a person, their
 * last day and how far through they are; everything that can be done is on the
 * exit's own page, because every act needs to know which task it is about.
 *
 * Anybody without `EDIT_RECORDS` gets their own notice first: they came here to
 * hand it in, or to see how it is going.
 */
export function OffboardingScreen() {
  const router = useRouter();
  const [view, setView] = useState<"open" | "closed" | "all">("open");
  const [query, setQuery] = useState("");
  const [starting, setStarting] = useState(false);

  const exits = useExits({
    state: view,
    q: query.trim() || undefined,
    pageSize: 50,
  });
  const isHr = useCan("EDIT_RECORDS");
  const canSetUp = useCan("MANAGE_SETTINGS");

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
          <>
            {isHr && (
              <Button
                variant="accent"
                size="sm"
                onClick={() => setStarting(true)}
              >
                <UserMinus aria-hidden="true" className="size-4" />
                Start an exit
              </Button>
            )}
            <RowActions
              label="More actions for exit management"
              items={[
                {
                  label: "Edit the exit checklist",
                  icon: <ListChecks />,
                  href: "/people/offboarding/checklist",
                  available: canSetUp,
                },
              ]}
            />
          </>
        }
      />

      <PageBody className="flex flex-col gap-6">
        {!isHr && <Resign defaultOpen onStarted={exits.reload} />}

        <FilterBar
          search={query}
          onSearchChange={setQuery}
          searchPlaceholder="Search name, staff number or reason"
          searchLabel="Search exits"
          applied={[]}
          actions={
            <SegmentedControl
              label="Which exits to show"
              value={view}
              onChange={setView}
              options={[
                { value: "open", label: "Leaving" },
                { value: "closed", label: "Left" },
                { value: "all", label: "Everyone" },
              ]}
            />
          }
        />

        {/* The one loading and failure rule. After a failed read this printed
            "Nobody is leaving" under the failure card, which is the one
            sentence about the company that nobody should be told on a guess. */}
        <LoadState
          loading={exits.loading}
          error={exits.error}
          subject="the exits"
          onRetry={exits.reload}
          hasData={exits.rows.length > 0}
          skeleton="table"
        >
          {exits.rows.length === 0 ? (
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
              action={
                isHr && !query.trim() && view !== "closed" ? (
                  <Button variant="accent" onClick={() => setStarting(true)}>
                    Start an exit
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <TableWrap caption="People leaving, their last day and how far through they are">
              <THead>
                <TH>Person</TH>
                <TH className="hidden md:table-cell">How</TH>
                <TH>Last day</TH>
                <TH className="hidden sm:table-cell">Where it is</TH>
              </THead>
              <TBody>
                {exits.rows.map((row) => (
                  <TR
                    key={row.id}
                    interactive
                    onClick={rowClick(() =>
                      router.push(`/people/offboarding/${row.id}`),
                    )}
                  >
                    <TDPrimary
                      avatar={row.employee.name}
                      personId={row.employee.id}
                      title={
                        <TextLink href={`/people/offboarding/${row.id}`}>
                          {row.employee.name}
                        </TextLink>
                      }
                      subtitle={[
                        row.employee.jobTitle,
                        row.employee.departmentName,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    />
                    <TD className="hidden md:table-cell">{row.kindLabel}</TD>
                    <TD className="tabular whitespace-nowrap">
                      {shortDate(row.lastWorkingDay)}
                    </TD>
                    <TD className="hidden sm:table-cell">
                      <StatusLine tone={statusDot(row.status)}>
                        {row.status === "IN_PROGRESS" && row.progress.total > 0
                          ? `${row.progress.done} of ${row.progress.total} done`
                          : row.statusLabel}
                      </StatusLine>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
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
