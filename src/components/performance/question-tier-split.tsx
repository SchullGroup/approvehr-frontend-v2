"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { appraiserTiersApi, splitWords } from "@/lib/api/appraiser-tiers";
import type { ApiQuestion } from "@/lib/api/performance";
import { TierSplitDialog } from "@/components/performance/tier-split-control";
import { useTierSplits } from "@/lib/store/appraiser-tiers";

/**
 * How one counting question's score is split across the tiers of appraiser: its section's split, or one of its
 * own. One line under the question and a small dialog to change it.
 *
 * ## Drawn only where it can be true
 *
 * The server sends `tierSplit` on every question (`null` for none) only where it has tiers, so a server that
 * predates them draws nothing: an absent field is not "uses its section's split". Only a question that counts
 * towards the score can have a split of its own, and only while the period is a draft (`editable`); the server
 * refuses anything else in its own sentence, which the dialog shows where the choice is made.
 */
export function QuestionTierSplit({
  question,
  editable,
  onChanged,
}: {
  question: ApiQuestion;
  editable: boolean;
  /** The list is read again after a change. */
  onChanged: () => void;
}) {
  const splits = useTierSplits();
  const [open, setOpen] = useState(false);
  if (
    splits.view === null ||
    question.tierSplit === undefined ||
    question.countsTowardsScore !== true
  )
    return null;
  const sectionSplit =
    question.sectionId == null
      ? null
      : (splits.sectionOf(question.sectionId)?.split ?? null);
  const own = question.tierSplit;
  const words =
    own !== null
      ? `Its own split: ${splitWords(own)}`
      : sectionSplit !== null
        ? `The section's split: ${splitWords(sectionSplit)}`
        : "Not split";
  return (
    <p className="mt-1 flex flex-wrap items-center gap-2 text-meta text-muted">
      <span>Appraiser tiers: {words}</span>
      {editable && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label={`Change appraiser tiers, ${question.prompt}`}
          onClick={() => setOpen(true)}
        >
          Change
        </Button>
      )}
      <TierSplitDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Appraiser tiers for this question"
        description="Give this question a split of its own. It replaces the section's split for this question only."
        removeLabel="Use the section's split"
        split={own}
        onSave={async (split) => {
          try {
            await appraiserTiersApi.setQuestionSplit(question.id, split);
            setOpen(false);
            onChanged();
            return null;
          } catch (caught) {
            return caught instanceof Error
              ? caught.message
              : "That did not save. Try again.";
          }
        }}
      />
    </p>
  );
}
