"use client";

import { useId } from "react";
import { Button } from "@/components/ui";
import {
  READY_MADE_QUESTIONS,
  offersReadyMade,
  readyMadeWording,
  type ReadyMadeQuestion,
} from "@/lib/performance/ready-made-questions";

/**
 * "Start from a ready-made question": Challenges and Recommendations, beside the Question box of the
 * Add questions form. A press hands the chosen one to `onPick`, which fills the box and sets a written
 * answer. It writes nothing itself: the person reads the wording, changes it if they like, and adds the
 * question as they would any other.
 *
 * Drawn only while the box is empty or still holds one of the ready-made wordings (`offersReadyMade`),
 * and the one whose wording is in the box is marked pressed, so switching between the two reads as a
 * choice and not as a pile of replaced text. Each button is `type="button"`: the form around it submits
 * on Enter and a button with no type would add the question.
 */
export function ReadyMadeQuestions({
  prompt,
  onPick,
}: {
  prompt: string;
  onPick: (question: ReadyMadeQuestion) => void;
}) {
  const labelId = useId();
  if (!offersReadyMade(prompt)) return null;
  const chosen = readyMadeWording(prompt);
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="flex flex-wrap items-center gap-2"
    >
      <span id={labelId} className="text-meta text-muted">
        Start from a ready-made question
      </span>
      {READY_MADE_QUESTIONS.map((one) => (
        <Button
          key={one.id}
          type="button"
          size="sm"
          variant="secondary"
          aria-pressed={chosen?.id === one.id}
          onClick={() => onPick(one)}
        >
          {one.label}
        </Button>
      ))}
    </div>
  );
}
