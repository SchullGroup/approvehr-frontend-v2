"use client";

import { Wrench } from "lucide-react";
import {
  Button,
  Disclosure,
  EmptyState,
  LedgerSection,
  LoadState,
  Money,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import type { ApiRepairRequest, RepairRequestStatus } from "@/lib/api/assets";
import {
  dayLabel,
  useRepairs,
  type Repair,
  type useRepairRequests,
} from "@/lib/store/assets";
import { FaultQueuePanel, isOpenFault } from "./fault-queue";

/**
 * What is broken, and what is being done about it: reported faults first,
 * because they wait on a decision, then what is in the workshop. What is
 * finished is one line that opens.
 */
export function RepairsTab({
  faults,
  onFinish,
  onMoveFault,
}: {
  faults: ReturnType<typeof useRepairRequests>;
  /** Both left out for a reader who may only look. */
  onFinish?: (repair: Repair) => void;
  onMoveFault?: (request: ApiRepairRequest, to: RepairRequestStatus) => void;
}) {
  const jobs = useRepairs({ state: "open" });
  const open = faults.requests.filter(isOpenFault);
  const nothing =
    !faults.loading &&
    !faults.error &&
    open.length === 0 &&
    !jobs.loading &&
    !jobs.error &&
    jobs.repairs.length === 0;

  return (
    <div className="flex flex-col gap-10">
      {nothing && (
        <EmptyState
          mood="all-clear"
          icon={<Wrench aria-hidden="true" />}
          title="Nothing is being fixed"
        />
      )}
      <FaultQueuePanel
        faults={{ ...faults, requests: open }}
        {...(onMoveFault ? { onMove: onMoveFault } : {})}
      />
      <RepairsPanel
        title="Being fixed"
        read={jobs}
        {...(onFinish ? { onFinish } : {})}
      />
      <Disclosure title="Finished repairs">
        <Finished
          faults={faults.requests.filter((request) => !isOpenFault(request))}
        />
      </Disclosure>
    </div>
  );
}

/** Asked for only once it is opened. */
function Finished({ faults }: { faults: readonly ApiRepairRequest[] }) {
  const done = useRepairs({ state: "completed" });
  if (
    !done.loading &&
    !done.error &&
    done.repairs.length === 0 &&
    faults.length === 0
  ) {
    return <p className="text-body-sm text-muted">None yet.</p>;
  }
  return (
    <div className="flex flex-col gap-8">
      <RepairsPanel title="Repairs" read={done} />
      <FaultQueuePanel
        faults={{
          requests: faults,
          loading: false,
          error: null,
          reload: () => {},
        }}
      />
    </div>
  );
}

/**
 * The workshop: what is out, with whom, and what it cost.
 *
 * Finishing a job is one press. Whether the item then goes back in the store or
 * stays with the person holding it is the API's rule, so nothing here decides it.
 */
export function RepairsPanel({
  title,
  read,
  onFinish,
}: {
  title: string;
  read: Pick<
    ReturnType<typeof useRepairs>,
    "repairs" | "loading" | "error" | "reload"
  >;
  onFinish?: (repair: Repair) => void;
}) {
  const { repairs, loading, error, reload } = read;
  if (!loading && !error && repairs.length === 0) return null;

  return (
    <LedgerSection title={title}>
      <LoadState
        loading={loading}
        error={error}
        subject="the repairs"
        onRetry={reload}
        hasData={repairs.length > 0}
        skeleton="table"
      >
        <TableWrap caption={title}>
          <THead>
            <TH>What is wrong</TH>
            <TH className="hidden md:table-cell">Who is fixing it</TH>
            <TH className="hidden sm:table-cell">Went in</TH>
            <TH align="right">Cost</TH>
            {onFinish && (
              <TH>
                <span className="sr-only">Actions</span>
              </TH>
            )}
          </THead>
          <TBody>
            {repairs.map((repair) => (
              <TR key={repair.id}>
                <TDPrimary
                  title={repair.description}
                  subtitle={
                    <span className="tabular">
                      {[repair.itemName, repair.tag]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  }
                />
                <TD className="hidden md:table-cell">{repair.vendor}</TD>
                <TD className="tabular hidden whitespace-nowrap sm:table-cell">
                  {dayLabel(repair.startedOn)}
                  {repair.completedOn && (
                    <span className="block text-meta text-muted">
                      Back {dayLabel(repair.completedOn)}
                    </span>
                  )}
                </TD>
                <TD align="right" className="tabular whitespace-nowrap">
                  {repair.cost !== null && (
                    <Money amount={repair.cost} size="sm" />
                  )}
                </TD>
                {onFinish && (
                  <TD align="right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onFinish(repair)}
                    >
                      It is fixed
                    </Button>
                  </TD>
                )}
              </TR>
            ))}
          </TBody>
        </TableWrap>
      </LoadState>
    </LedgerSection>
  );
}
