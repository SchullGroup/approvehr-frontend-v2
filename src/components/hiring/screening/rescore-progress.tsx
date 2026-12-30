"use client";

import { useState } from "react";
import { Button, ProgressMeter, Spinner } from "@/components/ui";
import type { RescoreProgress } from "@/lib/hiring/screening/model";
import { count } from "@/lib/hiring/screening/score";

/**
 * "Scoring everybody again, 1,240 of 4,210", while it happens.
 *
 * Saving criteria starts a re-score of everybody who has applied, and for a big
 * advert that takes a while. The bar is a real one (done out of total) when the API
 * says both, and a quiet line when it only says it is running. Nothing here blocks
 * anything: a person keeps editing, reading and deciding, and the scores on screen
 * move to the new version as they are ready.
 */

const CAUSE: Record<NonNullable<RescoreProgress["cause"]>, string> = {
  CRITERIA: "Scoring everybody again",
  PASS_MARK: "Working out who is below the new pass mark",
  CV_TEXT: "Scoring CVs as they are read",
};

export function RescoreBar({
  progress,
  onRestart,
}: {
  progress: RescoreProgress;
  /** Present only where the API offers to score everybody again. */
  onRestart?: (() => Promise<void>) | null | undefined;
}) {
  const [restarting, setRestarting] = useState(false);

  if (!progress.running) {
    if (!progress.failure) return null;
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-line py-3">
        <p className="min-w-0 flex-1 basis-64 text-body-sm text-ink">
          Scoring stopped part way, so some scores may be from before your last
          change. <span className="text-muted">{progress.failure}</span>
        </p>
        {onRestart && (
          <Button
            variant="outline"
            size="sm"
            loading={restarting}
            onClick={() => {
              setRestarting(true);
              void onRestart().finally(() => setRestarting(false));
            }}
          >
            Score everybody again
          </Button>
        )}
      </div>
    );
  }
  const heading = progress.cause ? CAUSE[progress.cause] : CAUSE.CRITERIA;
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-1.5 border-y border-line py-3"
    >
      {progress.total > 0 ? (
        <ProgressMeter
          label={heading}
          value={progress.done}
          max={progress.total}
          valueLabel={`${count(progress.done)} of ${count(progress.total)}`}
          tone="info"
          size="sm"
        />
      ) : (
        <p className="flex items-center gap-2 text-body-sm font-medium text-ink">
          <Spinner size="sm" label="Working" />
          {heading}
        </p>
      )}
      <p className="text-body-sm text-muted">You can keep working.</p>
    </div>
  );
}
