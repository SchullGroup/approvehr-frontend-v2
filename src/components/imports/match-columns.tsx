"use client";

import { useMemo, useState } from "react";
import { Button, Disclosure, Select } from "@/components/ui";
import type { CsvFile } from "@/lib/csv";
import {
  fieldOptions,
  groupColumns,
  mappingProblems,
  sampleFrom,
  type Mapping,
} from "@/lib/imports/mapping";
import type { Dictionary } from "@/lib/imports/spec";
import { AnswerRow, LineButton, Step } from "./parts";
import { plainHeading, rowsWord } from "./questions";

/** Left-out columns shown before "Show all": a payroll export can have forty. */
const FEW = 6;

/**
 * What each of their columns is, where a person has to look.
 *
 * The file is never edited and its headings can be anything. A column under our own heading is settled
 * and folded away. What is asked is what is missing, what we guessed from the name, and what we could not
 * place, each beside a value out of their own file: `state` and `state_of_origin` are the same words and
 * plainly different once "Lagos" is next to one and "Anambra" next to the other.
 *
 * Nothing is left out silently. A column nobody claims is listed, and the summary counts it again.
 */
export function MatchColumns({
  dictionary,
  csv,
  mapping,
  onChange,
  onBack,
  onContinue,
  busy,
  error,
}: {
  dictionary: Dictionary<string>;
  csv: CsvFile;
  mapping: Mapping;
  onChange: (heading: string, field: string) => void;
  onBack: () => void;
  onContinue: () => void;
  busy: boolean;
  error: string | null;
}) {
  const sample = (heading: string) => sampleFrom(csv.rows, heading);
  /* By our first guess and not by the answers, so a row stays where it is while it is being changed. */
  const groups = useMemo(
    () =>
      groupColumns(dictionary, csv.headers, (heading) =>
        sampleFrom(csv.rows, heading),
      ),
    [dictionary, csv],
  );
  const options = useMemo(() => fieldOptions(dictionary), [dictionary]);
  /* The ones missing when this opened stay on the page once answered, so an answer can be changed. */
  const [asked] = useState(
    () => mappingProblems(dictionary, mapping).missingRequired,
  );
  const [showAll, setShowAll] = useState(false);

  const problems = mappingProblems(dictionary, mapping);
  const ready =
    problems.missingRequired.length === 0 && problems.duplicates.length === 0;
  const headingOf = (field: string) =>
    csv.headers.find((heading) => mapping[heading] === field) ?? "";
  const claimed = new Map(
    Object.entries(mapping).flatMap(([heading, field]) =>
      field ? [[field, heading] as const] : [],
    ),
  );

  const becomes = (heading: string) => (
    <AnswerRow
      key={heading}
      title={plainHeading(heading)}
      detail={sample(heading) || "Empty in the first rows"}
    >
      <Select
        aria-label={`What ${plainHeading(heading)} is`}
        value={mapping[heading] ?? ""}
        onChange={(event) => {
          onChange(heading, event.target.value);
        }}
      >
        <option value="">Leave it out</option>
        {options.map((option) => {
          const holder = claimed.get(option.field);
          const taken = holder !== undefined && holder !== heading;
          return (
            <option key={option.field} value={option.field} disabled={taken}>
              {taken
                ? `${option.label} (from ${plainHeading(holder)})`
                : option.label}
            </option>
          );
        })}
      </Select>
    </AnswerRow>
  );

  const unmatched = showAll ? groups.unmatched : groups.unmatched.slice(0, FEW);
  const matched = csv.headers.filter((heading) => mapping[heading]).length;

  return (
    <Step
      title={
        asked.length > 0
          ? asked.length === 1
            ? `Which column is the ${dictionary.heading[asked[0] ?? ""] ?? ""}?`
            : "Which columns are these?"
          : groups.guessed.length + groups.unmatched.length > 0
            ? "Are these right?"
            : `All ${String(matched)} columns matched`
      }
      line={
        asked.length > 0
          ? `Every ${dictionary.noun.one} needs ${asked.length === 1 ? "one" : "them"}. Not in your file? Add ${asked.length === 1 ? "it" : "them"} and choose the file again.`
          : undefined
      }
      back={{ label: "Choose a different file", onSelect: onBack }}
      error={error}
      actions={
        <Button
          variant="accent"
          disabled={!ready}
          loading={busy}
          onClick={onContinue}
        >
          Check {rowsWord(csv.rows.length)}
        </Button>
      }
    >
      <div className="flex flex-col gap-8">
        {asked.length > 0 && (
          <ul className="border-t border-line">
            {asked.map((field) => {
              const now = headingOf(field);
              return (
                <AnswerRow key={field} title={dictionary.heading[field]}>
                  <Select
                    aria-label={`Which column is ${dictionary.heading[field] ?? field}`}
                    value={now}
                    onChange={(event) => {
                      const next = event.target.value;
                      if (now) onChange(now, "");
                      if (next) onChange(next, field);
                    }}
                  >
                    <option value="">Choose a column</option>
                    {csv.headers
                      .filter((heading) => heading === now || !mapping[heading])
                      .map((heading) => (
                        <option key={heading} value={heading}>
                          {sample(heading)
                            ? `${heading} (${sample(heading)})`
                            : heading}
                        </option>
                      ))}
                  </Select>
                </AnswerRow>
              );
            })}
          </ul>
        )}

        {problems.duplicates.map((duplicate) => (
          <p key={duplicate.field} className="text-body-sm text-ink">
            {duplicate.headings.join(" and ")} cannot both be{" "}
            {dictionary.heading[duplicate.field]}. Leave one out.
          </p>
        ))}

        {groups.guessed.length > 0 && (
          <Group title={asked.length > 0 ? "Are these right?" : null}>
            {groups.guessed.map(becomes)}
          </Group>
        )}

        {groups.unmatched.length > 0 && (
          <div>
            <Group
              title={
                groups.unmatched.length === 1
                  ? "1 column we did not recognise"
                  : `${String(groups.unmatched.length)} columns we did not recognise`
              }
            >
              {unmatched.map(becomes)}
            </Group>
            {groups.unmatched.length > unmatched.length && (
              <LineButton
                className="mt-2"
                onClick={() => {
                  setShowAll(true);
                }}
              >
                Show all {groups.unmatched.length}
              </LineButton>
            )}
          </div>
        )}

        {groups.settled.length > 0 && (
          <Disclosure
            className="border-0! bg-transparent"
            buttonClassName="px-0"
            title={
              groups.guessed.length + groups.unmatched.length + asked.length ===
              0
                ? "See them"
                : `${String(groups.settled.length)} more matched`
            }
          >
            <ul className="border-t border-line">
              {groups.settled.map(becomes)}
            </ul>
          </Disclosure>
        )}
      </div>
    </Step>
  );
}

function Group({
  title,
  children,
}: {
  title: string | null;
  children: React.ReactNode;
}) {
  return (
    <section>
      {title && (
        <h3 className="mb-2 text-body-sm font-semibold text-ink">{title}</h3>
      )}
      <ul className="border-t border-line">{children}</ul>
    </section>
  );
}
