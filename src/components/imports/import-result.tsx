"use client";

import { useEffect, useRef, useState } from "react";
import { ApprovalMark, Button, ButtonLink, Disclosure } from "@/components/ui";
import type { ImportSurface } from "@/lib/imports/surface";
import type { ApplyOutcome } from "@/lib/store/imports";
import { AnswerRow, LineButton } from "./parts";
import { rowsWord } from "./questions";

const count = (value: number): string => value.toLocaleString("en-NG");
const PAGE = 25;

/**
 * What the import did.
 *
 * ## Never a success without the number
 *
 * "Imported successfully" over 486 of 494 rows is the sentence that gets found out at the first payroll
 * run. So the heading counts what landed, and what did not is the line under it, named on request and one
 * press from being put right.
 *
 * ## A part that fails is not a file that failed
 *
 * A large file goes up in parts, each written in its own transaction. If part three does not go through,
 * parts one and two are already in, so it says which landed, which did not, and tries only those again.
 */
export function ImportOutcome({
  surface,
  filename,
  result,
  onDownload,
  onAnother,
  onRetry,
}: {
  surface: ImportSurface;
  filename: string;
  result: ApplyOutcome;
  onDownload: () => void;
  onAnother: () => void;
  /** Goes back to the check with only the rows that did not land. Those that did are never sent twice. */
  onRetry: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo?.({ top: 0 });
  }, []);

  const { noun } = surface.dictionary;
  const people = (value: number): string =>
    `${count(value)} ${value === 1 ? noun.one : noun.many}`;
  const byRow = new Map(result.problems.map((line) => [line.row, line]));
  /* Left alone on purpose, so there is nothing about them to put right. */
  const chosen = result.notImported.filter(
    (row) => byRow.get(row)?.duplicate?.decision === "skip",
  ).length;
  const missed = result.notImported.length - chosen;
  const landed = result.created + result.updated;

  const did =
    result.created > 0 && result.updated > 0
      ? `${people(result.created)} added, ${count(result.updated)} updated`
      : result.updated > 0
        ? `${people(result.updated)} updated`
        : `${people(result.created)} added`;
  const title = result.failure
    ? landed > 0
      ? "It stopped part way"
      : "Nothing was imported"
    : landed > 0
      ? did
      : "Nothing was imported";

  const also = (surface.linkedStats ?? []).flatMap((stat) => {
    const n = result.extras[stat.key];
    return n ? [`${count(n)} ${n === 1 ? stat.one : stat.many}`] : [];
  });

  const lines = [
    result.failure
      ? `${landed > 0 ? `${did}. ` : ""}${rowsWord(result.notImported.length)} ${result.notImported.length === 1 ? "was" : "were"} not sent. ${result.failure.message}`
      : null,
    !result.failure && missed > 0
      ? `${rowsWord(missed)} ${missed === 1 ? "was" : "were"} left out.`
      : null,
    !result.failure && chosen > 0
      ? `${people(chosen)} left alone, already on your list.`
      : null,
    !result.failure && result.notImported.length === 0
      ? `Every row in ${filename} is in.`
      : null,
    also.length > 0 ? `${also.join(", ")}.` : null,
  ].filter((line): line is string => line !== null);

  const shown = showAll
    ? result.notImported
    : result.notImported.slice(0, PAGE);

  return (
    <div className="mx-auto flex w-full max-w-[40rem] flex-col items-center pt-4 text-center sm:pt-8">
      {/* Nothing went in, so nothing is drawn: the resting mark carries a tick. */}
      {landed > 0 && (
        <ApprovalMark
          state={result.failure || missed > 0 ? "part" : "done"}
          size={112}
        />
      )}
      <h2
        ref={heading}
        tabIndex={-1}
        className="mt-6 text-h3 text-balance text-ink outline-none"
      >
        {title}
      </h2>
      <div role="status" className="mt-2 text-body-sm text-muted">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>

      <div className="mt-7 flex flex-wrap justify-center gap-3">
        {result.failure ? (
          <Button variant="accent" onClick={onRetry}>
            Try {result.notImported.length === 1 ? "that row" : "those rows"}{" "}
            again
          </Button>
        ) : (
          <ButtonLink href={surface.home.href} variant="accent">
            {surface.home.label}
          </ButtonLink>
        )}
        {!result.failure && missed > 0 ? (
          <Button variant="secondary" onClick={onRetry}>
            Fix {missed === 1 ? "that row" : `those ${count(missed)}`}
          </Button>
        ) : (
          <Button variant="secondary" onClick={onAnother}>
            Import another file
          </Button>
        )}
      </div>

      {(result.notImported.length > 0 || result.notes.length > 0) && (
        <div className="mt-12 w-full border-t border-line text-left">
          {result.notImported.length > 0 && (
            <Disclosure
              className="rounded-none border-0! border-b! border-line bg-transparent"
              buttonClassName="px-0"
              title={`${rowsWord(result.notImported.length)} not imported`}
            >
              <ul className="[&>li:last-child]:border-0">
                {shown.map((row) => {
                  const line = byRow.get(row);
                  return (
                    <AnswerRow
                      key={row}
                      title={
                        line?.name ?? line?.employeeNo ?? `Row ${String(row)}`
                      }
                      detail={
                        <>
                          {`Row ${String(row)}. `}
                          {line?.duplicate?.decision === "skip"
                            ? `You left ${line.duplicate.name} alone.`
                            : (line?.problems.find(
                                (issue) => issue.severity === "error",
                              )?.problem ??
                              "Not sent, because an earlier part failed.")}
                        </>
                      }
                    />
                  );
                })}
              </ul>
              <div className="flex gap-5 pt-2">
                {result.notImported.length > shown.length && (
                  <LineButton
                    onClick={() => {
                      setShowAll(true);
                    }}
                  >
                    Show all {count(result.notImported.length)}
                  </LineButton>
                )}
                <LineButton onClick={onDownload}>Download them</LineButton>
              </div>
            </Disclosure>
          )}
          {result.notes.length > 0 && (
            <Disclosure
              className="rounded-none border-0! border-b! border-line bg-transparent"
              buttonClassName="px-0"
              title="How the file was read"
            >
              <ul className="flex flex-col gap-3 text-body-sm text-muted">
                {result.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </Disclosure>
          )}
        </div>
      )}
    </div>
  );
}
