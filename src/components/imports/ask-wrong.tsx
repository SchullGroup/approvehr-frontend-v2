"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui";
import type { Dictionary } from "@/lib/imports/spec";
import { normalizeKey } from "@/lib/imports/spec";
import { AnswerRow, FixInput, LineButton, Step } from "./parts";
import {
  canRepeat,
  rowsWord,
  wrongTitle,
  type Issue,
  type Question,
} from "./questions";

type Wrong = Extract<Question, { kind: "wrong" }>;

/** Boxes drawn before "Show all". */
const PAGE = 25;

/**
 * One column, one kind of trouble, and a box for each.
 *
 * A value that is simply not known ("Femail" in Gender) is asked once for every row that has it. Anything
 * else is asked by person, because two people with the same impossible birthday do not share the right one.
 */
export function AskWrong({
  dictionary,
  question,
  sameForMany,
  fixes,
  onFix,
  onRecheck,
  onDownload,
  after,
  back,
  busy,
  error,
  onSettle,
}: {
  dictionary: Dictionary<string>;
  question: Wrong;
  sameForMany: readonly string[];
  fixes: Readonly<Record<string, string>>;
  onFix: (row: number, heading: string, value: string) => void;
  onRecheck: () => Promise<boolean>;
  onDownload: () => void;
  after: string | undefined;
  back: { label: string; onSelect: () => void };
  busy: boolean;
  error: string | null;
  onSettle: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const { issues, blocking, reason } = question;
  const units = useMemo(() => {
    if (reason !== "unknown") return issues.map((issue) => [issue]);
    const byValue = new Map<string, Issue[]>();
    for (const issue of issues) {
      const key = normalizeKey(issue.value ?? "");
      byValue.set(key, [...(byValue.get(key) ?? []), issue]);
    }
    return [...byValue.values()];
  }, [issues, reason]);

  const sentences = new Set(issues.map((issue) => issue.problem));
  const [shared] = sentences.size === 1 ? sentences : [];
  const fixOf = (issue: Issue): string =>
    fixes[`${String(issue.row)}:${issue.field}`] ?? "";
  /** Typed since the check, so worth checking again. */
  const typed = issues.filter((issue) => {
    const fix = fixOf(issue);
    return fix !== "" && fix !== issue.value;
  });
  const give = (unit: readonly Issue[], value: string) => {
    for (const issue of unit) onFix(issue.row, issue.field, value);
  };

  const empty = units.filter((unit) => unit[0] && fixOf(unit[0]) === "");
  const answers = new Set(typed.map(fixOf));
  const [answer] = answers.size === 1 ? answers : [];
  const shown = showAll ? units : units.slice(0, PAGE);
  const rows = new Set(issues.map((issue) => issue.row)).size;

  return (
    <Step
      title={wrongTitle(question.column, reason, rows, blocking)}
      line={shared}
      after={after}
      back={back}
      error={error}
      actions={
        typed.length > 0 || blocking ? (
          <>
            <Button
              variant="accent"
              disabled={typed.length === 0}
              loading={busy}
              onClick={() => void onRecheck()}
            >
              Check again
            </Button>
            {blocking && (
              <Button variant="secondary" disabled={busy} onClick={onSettle}>
                Leave {rowsWord(rows)} out
              </Button>
            )}
          </>
        ) : (
          <Button variant="accent" onClick={onSettle}>
            Done
          </Button>
        )
      }
    >
      <ul className="border-t border-line">
        {shown.map((unit) => {
          const [first] = unit;
          if (!first) return null;
          const together = reason === "unknown";
          return (
            <AnswerRow
              key={first.key}
              title={together ? first.value : first.who}
              detail={
                <>
                  <p>
                    {together
                      ? unit.length === 1
                        ? `${first.who}, row ${String(first.row)}`
                        : rowsWord(unit.length)
                      : `Row ${String(first.row)}`}
                    {!together &&
                      first.value &&
                      !first.problem.includes(first.value) &&
                      `, "${first.value}"`}
                  </p>
                  {shared === undefined && <p>{first.problem}</p>}
                </>
              }
            >
              {first.field !== "" && (
                <FixInput
                  dictionary={dictionary}
                  heading={first.field}
                  label={
                    together
                      ? `Instead of ${first.value ?? ""}`
                      : `${question.column} for ${first.who}, row ${String(first.row)}`
                  }
                  value={fixOf(first)}
                  onFix={(value) => {
                    give(unit, value);
                  }}
                />
              )}
            </AnswerRow>
          );
        })}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-x-5">
        {units.length > shown.length && (
          <LineButton
            onClick={() => {
              setShowAll(true);
            }}
          >
            Show all {units.length.toLocaleString("en-NG")}
          </LineButton>
        )}
        {answer !== undefined &&
          empty.length > 0 &&
          canRepeat(dictionary, sameForMany, question.field) && (
            <LineButton
              onClick={() => {
                for (const unit of empty) give(unit, answer);
              }}
            >
              Use &ldquo;{answer}&rdquo; for the other{" "}
              {empty.length === 1
                ? "one"
                : empty.length.toLocaleString("en-NG")}
            </LineButton>
          )}
        {blocking && issues.length > PAGE && (
          <LineButton onClick={onDownload}>
            Download them to fix in Excel
          </LineButton>
        )}
      </div>
    </Step>
  );
}
