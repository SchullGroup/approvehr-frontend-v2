"use client";

import { useState } from "react";
import {
  Button,
  Field,
  Input,
  LedgerSection,
  Skeleton,
  Textarea,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import {
  RATING_LABELS,
  RATING_MEANING,
  type ApiRatingLevel,
} from "@/lib/api/performance";
import { useCan } from "@/lib/permissions";
import { useRatingScale } from "@/lib/store/performance";
import { SettingDialog } from "./setting-dialog";
import { LOAD_FAILED, NEXT_PERIOD } from "./setting-copy";

/**
 * What each rating is called, in this company's own words.
 *
 * "Meets Expectations", "Meets expectation" and "On track" are the same scale in
 * three house styles, and the one that matters is the one already written in the
 * company's own appraisal guide. So the words are configuration.
 *
 * ## All of them on one form
 *
 * The rule is about the set: no two ratings may share a name. One at a time, two
 * names could not be swapped, because the first change clashed with the second. So
 * the form holds all of them, and saves all of them (`PUT
 * /performance/rating-scale` takes the whole set for the same reason).
 *
 * ## Saved and built-in are different states
 *
 * A company that has never chosen follows whatever the product ships; one that has
 * chosen keeps its words even if ours later move. "Use the built-in names" fills the
 * boxes and saves nothing by itself, and is offered only where a company's own words
 * are saved.
 *
 * ## A running period keeps the words it started with
 *
 * `ReviewCycle.scoringSnapshot` freezes the scale at activation, so renaming a
 * rating never rewrites one already given.
 */

/** The built-in word and meaning for every level of a scale of this size. */
const builtIn = (max: number): ApiRatingLevel[] =>
  Array.from({ length: max }, (_, index) => index + 1).map((level) => ({
    level,
    label: RATING_LABELS[level] ?? String(level),
    meaning: RATING_MEANING[level] ?? "",
  }));

/**
 * Why this set cannot be saved, in the API's own words, or null.
 *
 * Checked here **as well as** on the server, never instead of it, so nobody meets
 * the refusal by surprise after pressing Save.
 */
export function scaleProblem(
  entries: { level: number; label: string }[],
): string | null {
  /* Two characters at least, as the API holds it ("Give the level a word"). */
  const blank = entries.find((entry) => entry.label.trim().length < 2);
  if (blank) {
    return `Level ${String(blank.level)} needs a word.`;
  }
  const words = entries.map((entry) => entry.label.trim().toLowerCase());
  const clash = words.find((word, index) => words.indexOf(word) !== index);
  if (clash !== undefined) {
    return "Two levels cannot share a word, a reader could not tell them apart.";
  }
  return null;
}

/** What is wrong with one box, said under it. */
function boxProblem(
  entry: ApiRatingLevel,
  entries: ApiRatingLevel[],
): string | null {
  const word = entry.label.trim().toLowerCase();
  if (word.length < 2) return "Give it a name.";
  return entries.some(
    (other) =>
      other.level !== entry.level && other.label.trim().toLowerCase() === word,
  )
    ? "Another rating has this name."
    : null;
}

/** The names as they are now, lowest first, and one button that changes them. */
export function RatingNames() {
  const canManage = useCan("MANAGE_SETTINGS");
  const { scale, loading, error, editable, save } = useRatingScale();
  const editing = useOpened<true>();
  const names = [...scale.levels].sort((a, b) => a.level - b.level);

  return (
    <LedgerSection
      title="Rating names"
      action={
        /* With the read failed the boxes would hold the built-in names, and
           saving them would write over the company's own. */
        !loading &&
        !error &&
        editable &&
        canManage && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => editing.show(true)}
          >
            Change the names
          </Button>
        )
      }
    >
      {loading ? (
        <Skeleton className="h-40 w-full" />
      ) : error ? (
        <p className="text-body-sm text-muted">{LOAD_FAILED}</p>
      ) : (
        <ol className="divide-y divide-line border-y border-line">
          {names.map((entry) => (
            <li key={entry.level} className="flex gap-4 py-3 text-body-sm">
              <span className="tabular w-4 shrink-0 text-muted">
                {entry.level}
              </span>
              <span className="min-w-0">
                <span className="block font-medium text-ink">
                  {entry.label}
                </span>
                {entry.meaning && (
                  <span className="block text-muted">{entry.meaning}</span>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
      {editing.about && (
        <RatingNamesDialog
          key={editing.key}
          open={editing.open}
          levels={scale.levels}
          own={scale.source === "saved"}
          onClose={editing.close}
          onSave={save}
        />
      )}
    </LedgerSection>
  );
}

function RatingNamesDialog({
  open,
  levels,
  own,
  onClose,
  onSave,
}: {
  open: boolean;
  levels: ApiRatingLevel[];
  /** The company's own words are saved, so there is something to go back from. */
  own: boolean;
  onClose: () => void;
  onSave: (levels: ApiRatingLevel[]) => Promise<unknown>;
}) {
  const [draft, setDraft] = useState(levels);
  const [marked, setMarked] = useState(false);
  const [meanings, setMeanings] = useState(false);
  const set = (level: number, patch: Partial<ApiRatingLevel>) =>
    setDraft((was) =>
      was.map((entry) =>
        entry.level === level ? { ...entry, ...patch } : entry,
      ),
    );
  const changed = draft.some((entry, index) => {
    const saved = levels[index];
    return entry.label !== saved?.label || entry.meaning !== saved.meaning;
  });

  return (
    <SettingDialog
      open={open}
      onClose={onClose}
      title="Rating names"
      applies={`${NEXT_PERIOD} One that is running keeps the names it started with.`}
      start={
        own ? (
          <Button
            variant="ghost"
            onClick={() => {
              setDraft(builtIn(levels.length));
              setMarked(false);
            }}
          >
            Use the built-in names
          </Button>
        ) : undefined
      }
      check={() => {
        const fine = scaleProblem(draft) === null;
        setMarked(!fine);
        return fine;
      }}
      save={() =>
        changed
          ? onSave(
              draft.map((entry) => ({
                level: entry.level,
                label: entry.label.trim(),
                meaning: entry.meaning.trim(),
              })),
            )
          : null
      }
    >
      {/* Best first, the order a company's own guide is written in. */}
      {[...draft]
        .sort((a, b) => b.level - a.level)
        .map((entry) => {
          const problem = marked ? boxProblem(entry, draft) : null;
          return (
            <div key={entry.level} className="flex gap-3">
              <span
                aria-hidden="true"
                className="tabular flex h-10 w-4 shrink-0 items-center text-body-md font-semibold text-ink"
              >
                {entry.level}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Field
                  label={`Name for ${String(entry.level)}`}
                  hideLabel
                  {...(problem ? { error: problem } : {})}
                >
                  <Input
                    value={entry.label}
                    maxLength={40}
                    onChange={(event) =>
                      set(entry.level, { label: event.target.value })
                    }
                  />
                </Field>
                {meanings && (
                  <Field
                    label={`What ${String(entry.level)} means`}
                    hideLabel
                    optional
                  >
                    <Textarea
                      rows={2}
                      value={entry.meaning}
                      maxLength={300}
                      placeholder="What it means"
                      onChange={(event) =>
                        set(entry.level, { meaning: event.target.value })
                      }
                    />
                  </Field>
                )}
              </div>
            </div>
          );
        })}
      {!meanings && (
        <button
          type="button"
          onClick={() => setMeanings(true)}
          className="self-start text-body-sm font-medium text-accent-text underline-offset-4 hover:underline"
        >
          Say what each one means
        </button>
      )}
    </SettingDialog>
  );
}
