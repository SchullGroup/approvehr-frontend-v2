"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { InfoTooltip } from "@/components/ui/field";
import type { ApiEvidenceCheck, ApiFormQuestion } from "@/lib/api/performance";
import { useAppraisalCheck } from "@/lib/store/appraisal-check";
import { WriteBox } from "./focus-question";

/**
 * Two quiet things on a manager's last page, and only when there is something to say: the
 * evidence points to another mark, or a line would be hard to stand behind.
 *
 * Shown after they have given their own mark and never before, so it cannot steer it. Neither
 * holds Send back, and the only thing a manager can be asked for is a reason HR will read.
 */
export function BeforeSending({
  reviewId,
  rating,
  summary,
  answers,
  questions,
  saved,
  reason,
  onReason,
  onEdit,
}: {
  reviewId: string;
  /** Their overall mark, or null on a form that asks for none. */
  rating: number | null;
  summary: string;
  answers: string;
  questions: ApiFormQuestion[];
  saved: () => Promise<boolean>;
  reason: string;
  onReason: (next: string) => void;
  onEdit: (where: ApiFormQuestion | "mark" | "summary") => void;
}) {
  const { evidence, writing, checking } = useAppraisalCheck({
    reviewId,
    draft: {
      ...(rating === null ? {} : { rating }),
      ...(summary.trim() ? { summary: summary.trim() } : {}),
    },
    answers,
    saved,
  });
  const lines = writing?.available ? writing.lines : [];

  return (
    <>
      {evidence && (
        <Evidence
          evidence={evidence}
          reason={reason}
          onReason={onReason}
          onChange={() => onEdit("mark")}
        />
      )}
      {checking && (
        <p role="status" className="text-body-sm text-muted">
          Checking your wording
        </p>
      )}
      {lines.length > 0 && (
        <section aria-labelledby="wording" className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h2 id="wording" className="text-body-md font-medium text-ink">
              {lines.length === 1
                ? "One line to look at"
                : `${String(lines.length)} lines to look at`}
            </h2>
            <InfoTooltip
              label="About this check"
              text="AI read what you wrote, with names hidden. You decide what to change."
            />
          </div>
          <ul className="divide-y divide-line">
            {lines.map((line) => (
              <li key={`${line.questionId ?? ""}${line.quote}`}>
                <button
                  type="button"
                  onClick={() =>
                    onEdit(
                      questions.find((one) => one.id === line.questionId) ??
                        "summary",
                    )
                  }
                  className="group flex w-full cursor-pointer items-start gap-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <q className="text-body-sm font-medium break-words text-ink">
                      {line.quote}
                    </q>
                    <span className="text-body-sm text-body">
                      {line.says} {line.ask}
                    </span>
                  </span>
                  <Pencil
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-faint transition-colors group-hover:text-ink"
                  />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

const LINK =
  "cursor-pointer font-medium text-accent-text underline-offset-4 hover:underline";

const either = (marks: number[]) =>
  marks.length < 2
    ? marks.join("")
    : `${marks.slice(0, -1).join(", ")} or ${String(marks.at(-1))}`;

function Evidence({
  evidence,
  reason,
  onReason,
  onChange,
}: {
  evidence: ApiEvidenceCheck;
  reason: string;
  onReason: (next: string) => void;
  onChange: () => void;
}) {
  const [writing, setWriting] = useState(false);
  if (evidence.state !== "below" && evidence.state !== "above") return null;

  return (
    <section aria-labelledby="evidence" className="flex flex-col gap-2">
      <h2 id="evidence" className="text-body-md font-medium text-ink">
        The evidence points to {either(evidence.suggests)} out of 5.{" "}
        {evidence.averaged
          ? `Your ratings average ${String(evidence.gave)}.`
          : `You gave ${String(evidence.gave)}.`}
      </h2>
      <p className="text-body-sm text-muted">{evidence.from.join(" · ")}</p>
      {writing ? (
        <>
          <span id="keep-reason" className="sr-only">
            Why you are keeping your rating
          </span>
          <WriteBox
            labelledBy="keep-reason"
            value={reason}
            limit={500}
            onChange={onReason}
            placeholder="What does the evidence not show? HR reads this."
          />
        </>
      ) : (
        <>
          {reason && (
            <p className="text-body-sm break-words whitespace-pre-line text-ink">
              {reason}
            </p>
          )}
          <p className="flex flex-wrap gap-x-5 gap-y-1 text-body-sm">
            {!evidence.averaged && (
              <button type="button" onClick={onChange} className={LINK}>
                Change my rating
              </button>
            )}
            <button
              type="button"
              onClick={() => setWriting(true)}
              className={LINK}
            >
              {reason ? "Edit my reason" : "Keep it and say why"}
            </button>
          </p>
        </>
      )}
    </section>
  );
}
