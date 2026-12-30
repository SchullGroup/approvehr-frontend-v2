"use client";

import { useState } from "react";
import {
  Button,
  LedgerSection,
  LoadState,
  Modal,
  Skeleton,
} from "@/components/ui";
import {
  placesFromText,
  sameWord,
  withChips,
} from "@/lib/hiring/screening/criteria";
import type {
  Criteria,
  EducationLevel,
  SuggestedKeyword,
  Suggestion,
} from "@/lib/hiring/screening/model";

/**
 * Skills, years, a level and a place read out of the advert's own words.
 *
 * Nothing is applied until somebody presses Add beside it, and each comes with the
 * sentence it was read from, so it can be judged. What is added is an ordinary chip,
 * and is saved with the rest of the page.
 */

type Asked =
  | { status: "loading" }
  | { status: "ready"; suggestion: Suggestion }
  | { status: "failed"; message: string };

export function SuggestButton({
  criteria,
  scale,
  onSuggest,
  onAccept,
}: {
  criteria: Criteria;
  scale: EducationLevel[];
  onSuggest: () => Promise<Suggestion>;
  onAccept: (next: Criteria) => void;
}) {
  const [asked, setAsked] = useState<Asked | null>(null);

  async function ask() {
    setAsked({ status: "loading" });
    let answer: Asked;
    try {
      answer = { status: "ready", suggestion: await onSuggest() };
    } catch (error) {
      answer = {
        status: "failed",
        message:
          error instanceof Error && error.message
            ? error.message
            : "No suggestions could be made. Try again.",
      };
    }
    /* Closed while it was asking: it stays closed. */
    setAsked((now) => (now === null ? null : answer));
  }

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className="max-sm:h-11"
        onClick={() => void ask()}
      >
        Suggest from the advert
      </Button>
      {asked && (
        <Modal
          open
          onClose={() => setAsked(null)}
          title="From the advert"
          footer={
            <Button variant="accent" onClick={() => setAsked(null)}>
              Done
            </Button>
          }
        >
          {asked.status === "failed" ? (
            <p role="alert" className="text-body-sm text-ink">
              {asked.message}
            </p>
          ) : (
            <LoadState
              loading={asked.status === "loading"}
              error={null}
              subject="the suggestions"
              onRetry={() => void ask()}
              skeleton={<Skeleton className="h-40 w-full" />}
            >
              {asked.status === "ready" && (
                <Suggestions
                  suggestion={asked.suggestion}
                  criteria={criteria}
                  scale={scale}
                  onAccept={onAccept}
                />
              )}
            </LoadState>
          )}
        </Modal>
      )}
    </>
  );
}

function Suggestions({
  suggestion,
  criteria,
  scale,
  onAccept,
}: {
  suggestion: Suggestion;
  criteria: Criteria;
  scale: EducationLevel[];
  onAccept: (next: Criteria) => void;
}) {
  const have = [...criteria.mustHave, ...criteria.niceToHave];
  const fresh = (chips: SuggestedKeyword[]) =>
    chips.filter(
      (chip) => !have.some((had) => sameWord(had.label, chip.label)),
    );
  const must = fresh(suggestion.mustHave);
  const nice = fresh(suggestion.niceToHave);
  const places = suggestion.places.filter(
    (place) => !criteria.places.some((had) => sameWord(had, place)),
  );
  const years =
    suggestion.minYears !== null && criteria.minYears !== suggestion.minYears
      ? suggestion.minYears
      : null;
  const education =
    suggestion.education !== null && criteria.education !== suggestion.education
      ? suggestion.education
      : null;
  const levelName =
    scale.find((level) => level.value === education)?.label ?? "That level";
  const more = years !== null || education !== null || places.length > 0;

  if (must.length === 0 && nice.length === 0 && !more) {
    return (
      <p className="text-body-sm text-body">
        Nothing new. The advert names nothing specific, or it is already here.
      </p>
    );
  }

  /* What is kept is the skill and its spellings, not the sentence it came from. */
  const accept = (
    list: "mustHave" | "niceToHave",
    chips: SuggestedKeyword[],
  ): void =>
    onAccept(
      withChips(
        criteria,
        list,
        chips.map(({ id, label, aliases, weight }) => ({
          id,
          label,
          aliases,
          weight,
        })),
      ),
    );

  const skills = (
    title: "Must-have" | "Nice-to-have",
    list: "mustHave" | "niceToHave",
    chips: SuggestedKeyword[],
  ) =>
    chips.length > 0 && (
      <LedgerSection
        title={title}
        action={
          chips.length > 1 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => accept(list, chips)}
            >
              Add all {chips.length}{" "}
              <span className="sr-only">{title.toLowerCase()} suggestions</span>
            </Button>
          )
        }
      >
        <ul className="divide-y divide-line border-y border-line">
          {chips.map((chip) => (
            <Line
              key={chip.id}
              words={chip.label}
              from={chip.from}
              add={`Add ${chip.label} to ${title.toLowerCase()}`}
              onAdd={() => accept(list, [chip])}
            />
          ))}
        </ul>
      </LedgerSection>
    );

  return (
    <div className="flex flex-col gap-8">
      {skills("Must-have", "mustHave", must)}
      {skills("Nice-to-have", "niceToHave", nice)}
      {more && (
        <LedgerSection title="Also">
          <ul className="divide-y divide-line border-y border-line">
            {years !== null && (
              <Line
                words={`At least ${String(years)} ${years === 1 ? "year" : "years"}`}
                from={suggestion.minYearsFrom}
                add={`Ask for at least ${String(years)}`}
                onAdd={() => onAccept({ ...criteria, minYears: years })}
              />
            )}
            {education !== null && (
              <Line
                words={levelName}
                from={suggestion.educationFrom}
                add={`Ask for ${levelName}`}
                onAdd={() => onAccept({ ...criteria, education })}
              />
            )}
            {places.length > 0 && (
              <Line
                words={places.join(", ")}
                from={suggestion.placesFrom}
                add={`Count ${places.join(", ")} as the place`}
                onAdd={() =>
                  onAccept({
                    ...criteria,
                    places: placesFromText(places.join(","), criteria.places),
                  })
                }
              />
            )}
          </ul>
        </LedgerSection>
      )}
    </div>
  );
}

/** One thing to add, with the sentence it was read from. */
function Line({
  words,
  from,
  add,
  onAdd,
}: {
  words: string;
  from: string | null;
  /** The button's full name, for a screen reader. */
  add: string;
  onAdd: () => void;
}) {
  return (
    <li className="flex min-h-13 items-center justify-between gap-4 py-2">
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <span className="block text-body-sm font-medium text-ink">{words}</span>
        {from && (
          <span className="block text-body-sm text-muted">
            &ldquo;{from}&rdquo;
          </span>
        )}
      </span>
      <Button
        size="sm"
        variant="outline"
        className="shrink-0 max-sm:h-11"
        aria-label={add}
        onClick={onAdd}
      >
        Add
      </Button>
    </li>
  );
}
