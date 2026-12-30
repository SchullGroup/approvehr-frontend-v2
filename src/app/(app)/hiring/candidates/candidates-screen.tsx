"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import {
  ButtonLink,
  EmptyState,
  SegmentedControl,
  Skeleton,
} from "@/components/ui";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import type { ApplicationStatus } from "@/lib/api/careers";
import { usePermissions } from "@/lib/permissions";
import { AllApplicants } from "./all-applicants";
import { NewApplicants } from "./new-applicants";

/**
 * Everybody who has applied. It opens on the people nobody has looked at, one at a
 * time, because that is the work; the whole list is one press away.
 */

export type CandidatesView = "new" | "all";

const STATUSES = new Set<string>(["ADVANCED", "DECLINED", "WITHDRAWN"]);

export function CandidatesScreen({
  posting,
  status,
}: {
  posting: string;
  status: string;
}) {
  const { can, loading } = usePermissions();
  const [view, setView] = useState<CandidatesView>(
    status === "" || status === "RECEIVED" ? "new" : "all",
  );
  /* One job, kept while going between the two views. */
  const [job, setJob] = useState(posting);

  if (loading || !can("MANAGE_HIRING"))
    return (
      <LedgerPage>
        <PageHeader title="Candidates" />
        <PageBody>
          {loading ? (
            <>
              <Skeleton className="h-64 w-full" />
              <span className="sr-only-focusable">Loading candidates</span>
            </>
          ) : (
            <EmptyState
              plain
              icon={<Lock aria-hidden="true" />}
              title="You cannot see candidates"
              description="Ask whoever runs hiring to add you."
              action={
                <ButtonLink href="/hiring" variant="secondary" size="sm">
                  Back to jobs
                </ButtonLink>
              }
            />
          )}
        </PageBody>
      </LedgerPage>
    );

  const views = (waiting: number | null) => (
    <SegmentedControl
      label="Which candidates to show"
      value={view}
      onChange={setView}
      options={[
        { value: "new", label: waiting ? `New ${String(waiting)}` : "New" },
        { value: "all", label: "Everyone" },
      ]}
    />
  );

  return view === "new" ? (
    <NewApplicants job={job} onJob={setJob} views={views} />
  ) : (
    <AllApplicants
      job={job}
      onJob={setJob}
      views={views(null)}
      startStatus={STATUSES.has(status) ? (status as ApplicationStatus) : "ALL"}
    />
  );
}
