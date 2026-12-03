"use client";

import { Field, Input, Switch } from "@/components/ui";
import type { ApiQuestion } from "@/lib/api/performance";
import {
  MANAGER_WORDING_LABEL,
  MANAGER_WORDING_SWITCH,
  savedManagerWording,
} from "@/lib/performance/manager-wording";
import { questionCounter } from "@/lib/performance/question-limits";

/**
 * The second wording of a question, shown only to the manager: a switch, and, while it is on, a
 * second box.
 *
 * Drawn by the Add questions step and by the Questions dialog, so a question is worded the same way
 * wherever it is written. The caller decides whether it is offered (`wordingOffered`,
 * `keepsWording`) and renames its own first box to `EMPLOYEE_WORDING_LABEL` while this is on, so the
 * two boxes are told apart. Nothing here is a rule: what a question may carry is the API's, and a
 * refusal is its own sentence, shown by the form that saves.
 */
export function ManagerWordingField({
  on,
  onToggle,
  text,
  onText,
  problem,
  onEnter,
  disabled = false,
}: {
  on: boolean;
  onToggle: (next: boolean) => void;
  text: string;
  onText: (next: string) => void;
  /** What is wrong with the wording, said once somebody has tried to save. */
  problem?: string | null;
  /** Enter in the box saves, as it does in the question's own box. */
  onEnter?: () => void;
  /** A save is under way. */
  disabled?: boolean;
}) {
  const counter = questionCounter(text);
  return (
    <div className="flex flex-col gap-3">
      <Switch
        label={MANAGER_WORDING_SWITCH}
        checked={on}
        disabled={disabled}
        onChange={(event) => onToggle(event.target.checked)}
      />
      {on && (
        <Field
          label={MANAGER_WORDING_LABEL}
          {...(counter ? { help: counter } : {})}
          {...(problem ? { error: problem } : {})}
        >
          <Input
            value={text}
            disabled={disabled}
            onChange={(event) => onText(event.target.value)}
            onKeyDown={(event) => {
              if (
                onEnter &&
                event.key === "Enter" &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                event.stopPropagation();
                onEnter();
              }
            }}
          />
        </Field>
      )}
    </div>
  );
}

/**
 * A saved second wording under a question in a list, as a quiet line. Nothing for a question with
 * one wording: only the exception is tagged. The question's own words stay above it as they were.
 */
export function ManagerWordingLine({
  question,
}: {
  question: Pick<ApiQuestion, "managerPrompt">;
}) {
  const wording = savedManagerWording(question);
  if (wording === null) return null;
  return (
    <span className="mt-0.5 block break-words text-meta text-muted">
      For the manager: {wording}
    </span>
  );
}
