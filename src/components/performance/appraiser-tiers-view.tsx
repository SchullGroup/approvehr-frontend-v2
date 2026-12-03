"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { EmptyState, Field, LoadState, Select } from "@/components/ui";
import { AppraiserTiers } from "@/components/performance/appraiser-tiers";
import { stageWords } from "@/lib/performance/stage-words";
import {
  useAppraiserTiers,
  type useAppraiserTiers as UseAppraiserTiers,
} from "@/lib/store/appraiser-tiers";
import { useAppraisals } from "@/lib/store/performance";

type Cycle = { id: string; name: string; stageLabel: string };

/**
 * One period's tiers with the period picker above them.
 *
 * Drawn for a period whose read says it **uses tiers**. A period that uses none says so in the server's own
 * words and nothing else, and a server that has no tiers (a 404) draws nothing at all: the caller then shows the
 * screen it always showed.
 */
export function TiersForPeriod({
  cycles,
  cycleId,
  onChoose,
  tiers,
}: {
  cycles: readonly Cycle[];
  cycleId: string;
  onChoose: (id: string) => void;
  tiers: ReturnType<typeof UseAppraiserTiers>;
}) {
  const cycle = cycles.find((one) => one.id === cycleId);
  return (
    <div className="flex flex-col gap-5">
      <Field label="Appraisal period" className="w-auto min-w-64 max-w-full">
        <Select
          value={cycleId}
          onChange={(event) => onChoose(event.target.value)}
        >
          {cycles.map((one) => (
            <option key={one.id} value={one.id}>
              {one.name}, {stageWords(one.stageLabel)}
            </option>
          ))}
        </Select>
      </Field>
      {tiers.predates ? null : tiers.map !== null && !tiers.map.inUse ? (
        <p className="text-body-sm text-muted">{tiers.map.sentence}</p>
      ) : (
        <AppraiserTiers
          tiers={tiers}
          cycleName={cycle?.name ?? "This period"}
        />
      )}
    </div>
  );
}

/**
 * Who appraises whom for a company that splits scores across tiers but has not turned on several appraisers
 * per person: the one screen that company needs, so the tiers are reachable without a setting that decides
 * something else. It opens on the period in the address, else the latest one that has not been published.
 */
export function TiersOnlyPage() {
  const { cycles, loading, error, reload } = useAppraisals();
  const asked = useSearchParams()?.get("period") ?? "";
  const [chosen, setChosen] = useState<string>(asked);
  const fallback =
    cycles.find((one) => one.stage !== "PUBLISHED")?.id ?? cycles[0]?.id ?? "";
  const cycleId = cycles.some((one) => one.id === chosen) ? chosen : fallback;
  const tiers = useAppraiserTiers(cycleId === "" ? null : cycleId);

  return (
    <LoadState
      loading={loading}
      error={error ?? null}
      subject="the appraisal periods"
      onRetry={reload}
      hasData={cycles.length > 0}
      skeleton="table"
    >
      {cycles.length === 0 ? (
        <EmptyState
          compact
          title="No appraisal periods yet"
          description="Start one, and who appraises whom appears here."
        />
      ) : (
        <TiersForPeriod
          cycles={cycles}
          cycleId={cycleId}
          onChoose={setChosen}
          tiers={tiers}
        />
      )}
    </LoadState>
  );
}
