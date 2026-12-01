"use client";

import { useState } from "react";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  LoadState,
  Select,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiQuestion, ApiSection } from "@/lib/api/performance";
import {
  askedChoiceOf,
  askedOfChoice,
  type AskedChoice,
} from "@/lib/performance/subsection-ask";
import {
  allowedUnder,
  audienceChoiceOf,
  type AudienceChoice,
} from "@/lib/performance/section-audience";
import { whoIsAsked } from "@/lib/performance/who-is-asked";
import { usePeriodSections, useSectionAsk } from "@/lib/store/item-ratings";

/**
 * The sections whose overall rating this period asks on its review form, and of whom.
 *
 * A section worked out from its overall rating (Settings, Sections) has one rating of its own, and a
 * period decides whether to ask it on the form: the manager, the employee, or both. **A section is
 * never asked on a new period by itself**, so each is asked here, while the period is a draft, or its
 * rating is recorded under Competency ratings instead. A section already asked is kept on the list
 * whatever it is worked out from now, so it can be taken off.
 *
 * ## It follows the subsection control beside it, and decides nothing more
 *
 * One select per section (Off, Employee, Manager, Both) and a Save that appears once a choice has been
 * made. A choice a section cannot take (it is asked of the manager only, so not of the employee) is
 * not offered; where it is, the server refuses in its own sentence and that is shown as it comes. Once
 * the period has started the server refuses a change, so what it asks is plain text.
 */

const CHOICE_WORD: Record<AskedChoice, string> = {
  none: "Off",
  employee: "Employee",
  manager: "Manager",
  both: "Both",
};
const CHOICE_ORDER: AskedChoice[] = ["none", "employee", "manager", "both"];

/** A section's own audience as the choices the control may offer (`Off` is always open). */
const OF_AUDIENCE: Record<AudienceChoice, AskedChoice> = {
  person: "employee",
  manager: "manager",
  both: "both",
};

function offeredFor(section: ApiSection): AskedChoice[] {
  const allowed = allowedUnder(audienceChoiceOf(section.askedOf)).map(
    (choice) => OF_AUDIENCE[choice],
  );
  return CHOICE_ORDER.filter(
    (choice) => choice === "none" || allowed.includes(choice),
  );
}

/** The sections this period can ask: worked out from their overall rating, or already asked. */
function listed(
  sections: readonly ApiSection[],
  asked: ReadonlyMap<string, unknown>,
): ApiSection[] {
  return sections.filter(
    (section) =>
      section.workedOutFrom === "OVERALL_RATING" || asked.has(section.id),
  );
}

export function SectionChoices({
  cycleId,
  questions,
  onChanged,
}: {
  cycleId: string;
  /** The period's own questions that are a section's overall rating. */
  questions: ApiQuestion[];
  onChanged: () => void;
}) {
  const { sections, loading, error, reload } = usePeriodSections(cycleId);
  const askedOf = new Map(
    questions.flatMap((q) =>
      q.sectionId ? [[q.sectionId, q.askedOf] as const] : [],
    ),
  );
  const rows = listed(sections, askedOf);
  /* Nothing to draw when no section has an overall rating of its own: the card would be an empty
     list under a title. It is not drawn while the read is on its way or after it failed either. */
  if (!loading && error === null && rows.length === 0) return null;

  return (
    <Card>
      <CardHeader title="Overall ratings" />
      <CardBody>
        <LoadState
          loading={loading}
          error={error}
          subject="the sections"
          onRetry={reload}
          hasData={rows.length > 0}
          skeleton="list"
        >
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((section) => (
              <SectionRow
                key={section.id}
                cycleId={cycleId}
                section={section}
                saved={askedChoiceOf(askedOf.get(section.id))}
                onChanged={() => {
                  reload();
                  onChanged();
                }}
              />
            ))}
          </ul>
        </LoadState>
      </CardBody>
    </Card>
  );
}

function SectionRow({
  cycleId,
  section,
  saved,
  onChanged,
}: {
  cycleId: string;
  section: ApiSection;
  saved: AskedChoice;
  onChanged: () => void;
}) {
  const asking = useSectionAsk();
  const toast = useToast();
  const [picked, setPicked] = useState<AskedChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const chosen = picked ?? saved;
  const changed = chosen !== saved;
  /* Everything the section may take, and what it is already on even if it could no longer take it. */
  const options = offeredFor(section);
  const offered = options.includes(saved) ? options : [...options, saved];

  const write = async () => {
    setBusy(true);
    try {
      const body = askedOfChoice(chosen);
      if (body === null) await asking.stop(cycleId, section.id);
      else await asking.ask(cycleId, section.id, body);
      toast.push({
        title:
          chosen === "none"
            ? `${section.name} taken off the form`
            : saved === "none"
              ? `${section.name} added to the form`
              : `${section.name} updated`,
        tone: "success",
      });
      setPicked(null);
      onChanged();
    } catch (caught) {
      /* The server's own sentence, and the control goes back to what is held. */
      setPicked(null);
      toast.push({
        title: "That did not work",
        tone: "danger",
        detail:
          caught instanceof ApiError
            ? caught.message
            : "Something went wrong. Try again.",
      });
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-2">
      <span className="min-w-0 text-body-sm text-ink">{section.name}</span>
      <span className="flex shrink-0 items-center gap-2">
        <Select
          aria-label={`Who is asked for the overall rating of ${section.name}`}
          value={chosen}
          disabled={busy}
          onChange={(event) => setPicked(event.target.value as AskedChoice)}
          className="w-32"
        >
          {offered.map((choice) => (
            <option key={choice} value={choice}>
              {CHOICE_WORD[choice]}
            </option>
          ))}
        </Select>
        {changed && (
          <Button
            size="sm"
            variant="accent"
            loading={busy}
            onClick={() => void write()}
          >
            Save
          </Button>
        )}
      </span>
    </li>
  );
}

/**
 * The same sections as plain words, for a period that has started (or for somebody who cannot change
 * it): the name and who is asked, with nothing to press.
 */
export function SectionAskedList({ questions }: { questions: ApiQuestion[] }) {
  if (questions.length === 0) return null;
  return (
    <Card>
      <CardHeader title="Overall ratings" />
      <CardBody>
        <ul className="flex flex-col gap-2">
          {questions.map((q) => (
            <li
              key={q.id}
              className="flex items-center justify-between gap-3 rounded-md border border-line p-3 text-body-sm text-ink"
            >
              <span>{q.sectionName ?? q.prompt}</span>
              <span className="shrink-0 text-meta text-muted">
                {whoIsAsked(q.askedOf)}
              </span>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}
