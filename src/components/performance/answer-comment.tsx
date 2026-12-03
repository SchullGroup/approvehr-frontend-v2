"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Textarea } from "@/components/ui";
import {
  ADD_COMMENT,
  ANSWER_COMMENT_TOO_LONG,
  COMMENT_LABEL,
  COMMENT_WAITS_FOR_ANSWER,
  commentCounter,
  commentTooLong,
} from "@/lib/performance/answer-comments";

/**
 * A comment beside an answer: a reveal under the answer that opens a box.
 *
 * Drawn only where the server says the question takes one (`takesComment`), and never for words or a
 * file. Closed it is one plain line, so a form that allows comments is not a form with a box under every
 * question; opened, or already holding a comment, it is a labelled box with the count, from 900.
 *
 * ## What it says about where the comment is kept
 *
 * A comment is saved with the answer it sits on, the way the answer is, so once the question is answered
 * the header's "Saved" is about it too. Until then it is held on this page only, and the line under the box
 * says it is saved once the question is answered. It does not claim "Saved": nothing here has the server's
 * word for it.
 *
 * ## It never cuts a paste
 *
 * There is no `maxLength`: a person who pastes a paragraph past the limit keeps it, is told in the
 * server's own sentence, and the form holds them from going on until it is shortened (the page decides
 * that, from `commentTooLong`). Silently trimming what somebody wrote is the one thing worse than refusing it.
 *
 * It is a plain `textarea`, so the form's keys (a letter picks an option, Enter goes on) leave typing in it
 * alone; only Escape and Ctrl/Cmd Enter reach the page from here, as from every box.
 */
export function AnswerComment({
  value,
  onChange,
  answered,
}: {
  value: string;
  onChange: (next: string) => void;
  /** The question has an answer, so the comment travels with it. */
  answered: boolean;
}) {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const opened = useRef(false);
  /* Open at once where there is a comment to show: an earlier one, or one just typed. */
  const [open, setOpen] = useState(() => value.trim() !== "");

  /* Pressing the reveal puts the cursor in the box. Arriving on a page that already holds a comment
     does not: the page's own heading has the focus, as on every other page. */
  useEffect(() => {
    if (open && opened.current) box.current?.focus();
  }, [open]);

  const tooLong = commentTooLong(value);
  const counter = commentCounter(value);

  if (!open) {
    return (
      <p className="text-body-sm">
        {/* A finger needs more than a line of text to land on: 44px high on a touch screen. */}
        <button
          type="button"
          aria-expanded={false}
          onClick={() => {
            opened.current = true;
            setOpen(true);
          }}
          className="inline-flex min-h-6 cursor-pointer items-center font-medium text-accent-text underline decoration-accent-line underline-offset-4 hover:decoration-accent pointer-coarse:min-h-11"
        >
          {ADD_COMMENT}
        </button>
      </p>
    );
  }

  const notes = `${id}-notes`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-meta font-medium text-muted">
        {COMMENT_LABEL}
      </label>
      <Textarea
        ref={box}
        id={id}
        rows={3}
        value={value}
        aria-invalid={tooLong || undefined}
        aria-describedby={notes}
        onChange={(event) => onChange(event.target.value)}
      />
      <div
        id={notes}
        aria-live="polite"
        className="flex flex-col gap-0.5 text-meta"
      >
        {counter && (
          <p
            className={tooLong ? "font-medium text-danger-text" : "text-muted"}
          >
            {counter}
          </p>
        )}
        {tooLong && (
          <p className="text-danger-text">{ANSWER_COMMENT_TOO_LONG}</p>
        )}
        {!answered && <p className="text-muted">{COMMENT_WAITS_FOR_ANSWER}</p>}
      </div>
    </div>
  );
}
