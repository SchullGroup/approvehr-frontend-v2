"use client";

import { useEffect, useState } from "react";
import {
  performanceApi,
  type ApiEvidenceCheck,
  type ApiWritingCheck,
} from "@/lib/api/performance";
import { useAssistantAvailable } from "./ai";
import { useSession } from "./session";

/**
 * What a manager is shown before they send an appraisal: where the evidence points, and which of
 * their lines would be hard to stand behind. Advice, so a check that fails is simply not there:
 * nothing about sending waits for it.
 */

type Draft = { rating?: number; summary?: string };
type Checked = {
  evidence?: ApiEvidenceCheck;
  writing?: ApiWritingCheck | null;
};

/** The last thing checked, so going back to one answer and returning does not ask again. */
let kept: { key: string; checked: Checked } | null = null;

export function forgetAppraisalCheck() {
  kept = null;
}

export function useAppraisalCheck({
  reviewId,
  draft,
  answers,
  saved,
}: {
  reviewId: string;
  draft: Draft;
  /** Everything written so far, as one string: a change to it is what makes a check stale. */
  answers: string;
  /** Resolves once the answers are on the server, which is where the check reads them. */
  saved: () => Promise<boolean>;
}): {
  evidence: ApiEvidenceCheck | null;
  writing: ApiWritingCheck | null;
  checking: boolean;
} {
  const { isConnected } = useSession();
  const { available: readsWriting, loading } =
    useAssistantAvailable("appraisals");
  const key = JSON.stringify([reviewId, draft, answers, readsWriting]);
  const [checked, setChecked] = useState<{ key: string } & Checked>(() => ({
    key,
    ...(kept?.key === key ? kept.checked : {}),
  }));

  useEffect(() => {
    if (!isConnected || loading || kept?.key === key) return;
    let gone = false;
    const checkedSoFar: Checked = {};
    const add = (next: Checked) => {
      Object.assign(checkedSoFar, next);
      kept = { key, checked: checkedSoFar };
      if (!gone) setChecked({ key, ...checkedSoFar });
    };
    void (async () => {
      if (!(await saved().catch(() => false)) || gone) return;
      const { rating, summary } = JSON.parse(key)[1] as Draft;
      void performanceApi
        .evidenceCheck(reviewId, { rating })
        .then((evidence) => add({ evidence }))
        .catch(() => undefined);
      if (!readsWriting) return add({ writing: null });
      await performanceApi
        .writingCheck(reviewId, { rating, summary })
        .then((writing) => add({ writing }))
        .catch(() => add({ writing: null }));
    })();
    return () => {
      gone = true;
    };
    // `saved` is a new function each render and says the same thing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, isConnected, loading]);

  const now: Checked = checked.key === key ? checked : {};
  return {
    evidence: now.evidence ?? null,
    writing: now.writing ?? null,
    checking: isConnected && readsWriting && now.writing === undefined,
  };
}
