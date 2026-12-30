"use client";

import { useState } from "react";
import {
  Button,
  Disclosure,
  Fact,
  Facts,
  Field,
  FieldRow,
  Input,
  Modal,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { AssessmentEntry } from "@/lib/hiring/screening/model";
import { numberOf } from "@/lib/hiring/screening/assessment-file";
import { useAssessmentHistory } from "@/lib/hiring/screening/use-screening";
import { formatDateShort } from "@/lib/time";

/**
 * A person's assessment results: what each test says now, where every value came
 * from, and a form to type one in.
 *
 * ## A result is a mark and what it was out of
 *
 * 42 out of 60 and 70 out of 100 are the same result, so the pass mark reads both as
 * a percentage and this shows the percentage beside the mark. A person who sat two
 * tests has two results, each under its own name.
 *
 * ## Nothing is lost
 *
 * A newer result replaces the one in use and the older value stays in the history,
 * with who brought it and whether it came from a file or was typed, so a figure on a
 * list can always be traced to its source.
 */

const pad = (value: number): string =>
  Number.isInteger(value) ? String(value) : value.toFixed(1);

/** "42 out of 60 (70%)", or "58.5%" when the mark was already a percentage. */
export function resultWords(result: {
  score: number | null;
  max: number | null;
  percent: number | null;
}): string {
  if (result.score === null) return "removed";
  if (result.max === null) return `${pad(result.score)}%`;
  return `${pad(result.score)} out of ${pad(result.max)}${
    result.percent !== null ? ` (${pad(result.percent)}%)` : ""
  }`;
}

type History = ReturnType<typeof useAssessmentHistory>;

/** The results in use, with the ones they replaced folded under them. */
export function AssessmentResults({ history }: { history: History }) {
  return (
    <section aria-label="Test results" className="flex flex-col gap-3">
      {history.current.length > 0 && (
        <Facts>
          {history.current.map((result) => (
            <Fact key={result.test} label={result.test}>
              {resultWords(result)}
              {result.takenOn && (
                <span className="font-normal text-muted">
                  {" "}
                  on {formatDateShort(result.takenOn, "Africa/Lagos")}
                </span>
              )}
            </Fact>
          ))}
        </Facts>
      )}
      {history.entries.length > history.current.length && (
        <Disclosure dense title="Earlier results">
          <ul className="divide-y divide-line">
            {history.entries.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap justify-between gap-2 py-2 text-body-sm text-muted"
              >
                <span>
                  <EntryLine entry={entry} />
                </span>
                <span>{formatDateShort(entry.at, "Africa/Lagos")}</span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </section>
  );
}

/** One result typed in by hand. A whole advert's come from an import. */
export function AssessmentDialog({
  open,
  onClose,
  history,
}: {
  open: boolean;
  onClose: () => void;
  history: History;
}) {
  const [test, setTest] = useState("");
  const [score, setScore] = useState("");
  const [max, setMax] = useState("");
  const [taken, setTaken] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const typed = score.trim() !== "";
  const scoreValue = numberOf(score);
  const maxValue = max.trim() === "" ? null : numberOf(max);
  const maxBad = max.trim() !== "" && (maxValue === null || maxValue <= 0);
  const ceiling = maxValue === null ? 100 : maxValue;
  const scoreBad =
    typed && (scoreValue === null || (!maxBad && scoreValue > ceiling));
  const bad = scoreBad || maxBad;

  async function save() {
    if (scoreValue === null || bad) return;
    setSaving(true);
    setProblem(null);
    try {
      await history.enter({
        test: test.trim() === "" ? null : test.trim(),
        score: scoreValue,
        max: maxValue,
        takenOn: taken === "" ? null : taken,
      });
      setTest("");
      setScore("");
      setMax("");
      setTaken("");
      onClose();
    } catch (error) {
      setProblem(
        error instanceof ApiError
          ? (error.fieldErrors[0]?.message ?? error.message)
          : "That was not saved. Try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Add a test result"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={!typed || bad}
            onClick={() => void save()}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Which test" optional>
          <Input
            value={test}
            maxLength={80}
            placeholder="Assessment"
            onChange={(event) => setTest(event.target.value)}
          />
        </Field>
        <FieldRow>
          <Field
            label="Score"
            required
            {...(scoreBad
              ? { error: `A number from 0 to ${pad(ceiling)}.` }
              : {})}
          >
            <Input
              inputMode="decimal"
              value={score}
              onChange={(event) => setScore(event.target.value)}
            />
          </Field>
          <Field
            label="Out of"
            {...(maxBad ? { error: "A number more than 0." } : {})}
          >
            <Input
              inputMode="decimal"
              value={max}
              placeholder="100"
              onChange={(event) => setMax(event.target.value)}
            />
          </Field>
        </FieldRow>
        <Field label="Date taken" optional>
          <Input
            type="date"
            value={taken}
            onChange={(event) => setTaken(event.target.value)}
          />
        </Field>
        {problem && (
          <p role="alert" className="text-body-sm text-ink">
            {problem}
          </p>
        )}
      </div>
    </Modal>
  );
}

function EntryLine({ entry }: { entry: AssessmentEntry }) {
  return (
    <>
      {entry.test}:{" "}
      {entry.cleared
        ? "removed"
        : `${resultWords(entry)}, ${entry.source === "IMPORT" ? "imported" : "typed in"}`}
      {entry.by ? ` by ${entry.by}` : ""}
    </>
  );
}
