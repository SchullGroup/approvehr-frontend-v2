"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Modal, Spinner, Tabs } from "@/components/ui";
import type { TabItem } from "@/components/ui/tabs";
import { LoadFailure } from "@/components/portal/load-failure";
import { useFlagBreakdown } from "@/lib/store/performance";
import {
  BuiltTab,
  ManagerVsEvidenceTab,
  ObjectiveDetail,
  ObjectivesTab,
  OverTimeTab,
  PeersDetail,
  WorkDetail,
  WorkTab,
  type Drill,
  type Tab,
} from "./breakdown-tabs";

const TABS: TabItem[] = [
  { id: "built", label: "How the mark was built" },
  { id: "evidence", label: "Manager vs evidence" },
  { id: "objectives", label: "Objectives" },
  { id: "work", label: "Work done" },
  { id: "time", label: "Over time and peers" },
];

/**
 * One person's mark taken apart, in a full-size dialog. Nothing is requested
 * until it opens. The chart comes first on each tab and the detail only on a
 * click, as a second level in the same dialog with a way back.
 */
export function BreakdownModal({
  cycleId,
  employeeId,
  name,
  open,
  onClose,
}: {
  cycleId: string;
  employeeId: string;
  name: string;
  open: boolean;
  onClose: () => void;
}) {
  const { breakdown, loading, error, reload } = useFlagBreakdown(
    cycleId,
    employeeId,
    open,
  );
  const [tab, setTab] = useState<Tab>("built");
  const [drill, setDrill] = useState<Drill | null>(null);

  const close = () => {
    setDrill(null);
    onClose();
  };
  const goTab = (id: string) => {
    setTab(id as Tab);
    setDrill(null);
  };

  return (
    <Modal open={open} onClose={close} title={name} size="full">
      {error ? (
        <LoadFailure subject="the breakdown" error={error} onRetry={reload} />
      ) : loading ? (
        <div
          className="flex items-center gap-2 py-10 text-body-sm text-muted"
          role="status"
        >
          <Spinner /> Loading the breakdown
        </div>
      ) : !breakdown ? (
        <p className="py-10 text-body-sm text-muted">
          There is no breakdown to show for this person.
        </p>
      ) : drill ? (
        <div>
          <button
            type="button"
            onClick={() => setDrill(null)}
            className="mb-4 flex items-center gap-1.5 text-body-sm font-medium text-accent-text hover:underline"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back
          </button>
          {drill.kind === "objective" && (
            <ObjectiveDetail
              cycleId={cycleId}
              employeeId={employeeId}
              data={breakdown}
              objectiveId={drill.id}
            />
          )}
          {drill.kind === "peers" && <PeersDetail data={breakdown} />}
          {drill.kind === "work" && (
            <WorkDetail
              cycleId={cycleId}
              employeeId={employeeId}
              title={drill.title}
              filter={drill.filter}
            />
          )}
        </div>
      ) : (
        <Tabs items={TABS} value={tab} onChange={goTab}>
          {tab === "built" && <BuiltTab data={breakdown} />}
          {tab === "evidence" && (
            <ManagerVsEvidenceTab data={breakdown} onDrill={setDrill} />
          )}
          {tab === "objectives" && (
            <ObjectivesTab data={breakdown} onDrill={setDrill} />
          )}
          {tab === "work" && <WorkTab data={breakdown} onDrill={setDrill} />}
          {tab === "time" && <OverTimeTab data={breakdown} />}
        </Tabs>
      )}
    </Modal>
  );
}
