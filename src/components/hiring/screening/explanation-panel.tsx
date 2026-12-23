"use client";

import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  Button,
  ButtonLink,
  Disclosure,
  Skeleton,
  StatusLine,
} from "@/components/ui";
import type {
  CriterionKind,
  Evidence,
  Explanation,
  ExplanationItem,
  ScreeningSubject,
} from "@/lib/hiring/screening/model";
import {
  STALE_NOTE,
  VERDICT_WORDS,
  statusWords,
} from "@/lib/hiring/screening/score";
import { useExplanation } from "@/lib/hiring/screening/use-screening";

/**
 * Why somebody has the score they have.
 *
 * ## What it shows, and what it does not
 *
 * One row per thing the advert asked for: matched, partly, missing, or unknown,
 * with the few words of the CV that say so, the credit it earned, and how sure the
 * match is. Each of the five parts says how much of the 100 it carries. The score
 * is what is read; how it was worked out is folded under it. **Never the CV itself**: only the short stretches the match
 * was made on, so reading this is not a way round the audited route that opens a
 * file.
 *
 * ## "Unknown" is not "missing"
 *
 * A CV that does not say how many years somebody has worked has not said it is
 * none. That row reads "Unknown", says it is left out of the score, and counts
 * neither for nor against.
 *
 * ## Staff only
 *
 * It is drawn on the record and on a queue row, both of which need the hiring
 * permissions. The narrow view an interview panelist has is a different screen and
 * shows no score.
 */

const GROUPS: { kind: CriterionKind; title: string }[] = [
  { kind: "MUST_HAVE", title: "Must-have skills" },
  { kind: "NICE_TO_HAVE", title: "Nice-to-have skills" },
  { kind: "YEARS", title: "Years of experience" },
  { kind: "EDUCATION", title: "Education level" },
  { kind: "LOCATION", title: "Location" },
];

const VERDICT_DOT = {
  MATCHED: "good",
  PARTIAL: "moving",
  MISSING: "quiet",
  UNKNOWN: "quiet",
} as const;

const CONFIDENCE_WORDS = {
  HIGH: "Sure of this match",
  MEDIUM: "Fairly sure of this match",
  LOW: "Not very sure of this match",
} as const;

const SOURCE_WORDS = {
  cv: "From the CV",
  cover_note: "From the cover note",
  answer: "From an answer on the form",
} as const;

/** The text cut into plain stretches and the words to mark, in order. */
export function markedParts(
  text: string,
  marks: readonly string[],
): { text: string; marked: boolean }[] {
  const words = [...new Set(marks.map((mark) => mark.trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (words.length === 0) return [{ text, marked: false }];
  const pattern = new RegExp(`(${words.join("|")})`, "gi");
  const out: { text: string; marked: boolean }[] = [];
  let last = 0;
  for (const found of text.matchAll(pattern)) {
    const at = found.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at), marked: false });
    out.push({ text: found[0], marked: true });
    last = at + found[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), marked: false });
  return out;
}

/** A short stretch of what somebody wrote, with the matched words marked. */
function Snippet({ evidence }: { evidence: Evidence }) {
  return (
    <blockquote className="rounded-md border-l-2 border-accent-line bg-canvas px-3 py-1.5 text-meta leading-relaxed text-body [overflow-wrap:anywhere]">
      <span className="sr-only">{SOURCE_WORDS[evidence.source]}: </span>
      {markedParts(evidence.text, evidence.marks).map((part, index) =>
        part.marked ? (
          <mark
            key={index}
            className="rounded-sm bg-accent-soft px-0.5 font-medium text-ink"
          >
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
      {evidence.source !== "cv" && (
        <span className="ml-1 text-faint">
          ({SOURCE_WORDS[evidence.source]})
        </span>
      )}
    </blockquote>
  );
}

/** How much credit a criterion earned, in words. */
function creditWords(item: ExplanationItem): string {
  if (item.verdict === "UNKNOWN" || item.value === null)
    return "Left out of the score";
  if (item.value >= 1) return "Full credit";
  if (item.value <= 0) return "No credit";
  return `${String(Math.round(item.value * 100))}% credit`;
}

function Item({ item }: { item: ExplanationItem }) {
  const words = VERDICT_WORDS[item.verdict];
  return (
    <li className="flex flex-col gap-1.5 py-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 text-body-sm font-medium text-ink [overflow-wrap:anywhere]">
          {item.label}
        </span>
        <StatusLine tone={VERDICT_DOT[item.verdict]}>{words.label}</StatusLine>
        {item.confidence &&
          (item.verdict === "MATCHED" || item.verdict === "PARTIAL") && (
            <span className="text-meta text-muted">
              {CONFIDENCE_WORDS[item.confidence]}
            </span>
          )}
        <span className="tabular ml-auto text-meta text-muted">
          {creditWords(item)}
        </span>
      </div>
      {item.note && <p className="text-meta text-muted">{item.note}</p>}
      {item.evidence.map((evidence, index) => (
        <Snippet key={index} evidence={evidence} />
      ))}
    </li>
  );
}

/** Where they stand against the pass mark: a place to look, and who kept them if so. */
function StandingNote({ explanation }: { explanation: Explanation }) {
  const standing = explanation.standing;
  if (!standing) return null;
  if (standing.kept) {
    return (
      <p className="text-body-sm text-body">
        Kept in the running by {standing.kept.by ?? "a person"}:{" "}
        {standing.kept.reason}
      </p>
    );
  }
  if (!standing.below) return null;
  return (
    <div>
      <StatusLine tone="waiting" strong>
        Below the pass mark
      </StatusLine>
      {standing.reasons.map((reason) => (
        <p key={reason.kind} className="mt-1 pl-4 text-body-sm text-muted">
          {reason.text}
        </p>
      ))}
    </div>
  );
}

/**
 * The share of the 100 a part carries: its weight out of the weight of every part
 * that could be judged. `null` when it was left out.
 */
function shareOf(explanation: Explanation, kind: CriterionKind): number | null {
  const counted = explanation.groups.filter((group) => group.judged);
  const total = counted.reduce((sum, group) => sum + group.weight, 0);
  const mine = counted.find((group) => group.kind === kind);
  if (!mine || total === 0) return null;
  return Math.round((100 * mine.weight) / total);
}

/**
 * The explanation as it was given. A pure view: the container below fetches it.
 */
export function ExplanationView({
  explanation,
  criteriaHref,
  onRetryReading,
}: {
  explanation: Explanation;
  /** Where criteria are written, for the "no criteria yet" case. */
  criteriaHref?: string | undefined;
  /** Present only where the API offers to read a CV again. */
  onRetryReading?: (() => Promise<void>) | undefined;
}) {
  const [retrying, setRetrying] = useState(false);
  const fit = {
    status: explanation.status,
    score: explanation.score,
    version: explanation.version,
    stale: explanation.stale,
  };
  const words = statusWords(fit);

  if (explanation.status === "NO_CRITERIA") {
    return (
      <div
        className="flex flex-col items-start gap-3"
        data-testid="explanation"
      >
        <p className="text-body-sm text-body">{words.detail}</p>
        {criteriaHref && (
          <ButtonLink href={criteriaHref} variant="secondary" size="sm">
            Add criteria
          </ButtonLink>
        )}
      </div>
    );
  }

  if (explanation.status !== "SCORED" || explanation.score === null) {
    const { extraction } = explanation;
    return (
      <div
        className="flex flex-col items-start gap-3"
        data-testid="explanation"
      >
        <StatusLine
          strong
          tone={
            extraction.state === "NO_TEXT" ||
            extraction.state === "COULD_NOT_READ"
              ? "waiting"
              : "quiet"
          }
        >
          {words.label}
        </StatusLine>
        {/* The API's own sentence says why this CV has no score; where it wrote
            none, ours does. Never both, which would say the same thing twice. */}
        <p className="text-body-sm text-body">
          {extraction.reason ?? words.detail}
        </p>
        <StandingNote explanation={explanation} />
        {extraction.canRetry && onRetryReading && (
          <Button
            variant="secondary"
            size="sm"
            loading={retrying}
            onClick={() => {
              setRetrying(true);
              void onRetryReading().finally(() => setRetrying(false));
            }}
          >
            Try reading it again
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4" data-testid="explanation">
      <div className="flex flex-col gap-1.5">
        <p className="flex items-baseline gap-2">
          <span className="tabular text-h3 text-ink">{explanation.score}</span>
          <span className="text-body-sm text-muted">
            Fit score out of 100. Advice only: a person decides.
          </span>
        </p>
        {explanation.coverage !== null && explanation.coverage < 60 && (
          <p className="text-body-sm text-muted">
            The CV only covered {String(explanation.coverage)}% of what you
            asked for.
          </p>
        )}
        {explanation.stale && (
          <p className="text-body-sm text-muted">{STALE_NOTE}</p>
        )}
      </div>

      <StandingNote explanation={explanation} />

      <Disclosure dense title="How this was worked out" keepMounted>
        <div className="flex flex-col gap-5">
          {GROUPS.map((group) => {
            const items = explanation.items.filter(
              (item) => item.kind === group.kind,
            );
            if (items.length === 0) return null;
            const share = shareOf(explanation, group.kind);
            return (
              <section key={group.kind} aria-label={group.title}>
                <h4 className="flex flex-wrap items-baseline justify-between gap-x-2 text-body-sm font-semibold text-ink">
                  {group.title}
                  <span className="tabular font-normal text-muted">
                    {share === null
                      ? "Left out: nothing in it could be judged"
                      : `Counts for ${String(share)} of the 100`}
                  </span>
                </h4>
                <ul className="mt-1 divide-y divide-line">
                  {items.map((item) => (
                    <Item key={item.id} item={item} />
                  ))}
                </ul>
              </section>
            );
          })}
          {(explanation.formula || explanation.version !== null) && (
            <p className="text-meta text-muted">
              {explanation.formula}{" "}
              {explanation.version !== null &&
                `Version ${String(explanation.version)} of the criteria.`}
            </p>
          )}
        </div>
      </Disclosure>
    </div>
  );
}

/** The explanation, fetched. Used where it sits open on a record. */
export function ExplanationPanel({
  subject,
  criteriaHref,
  enabled = true,
  state: given,
}: {
  subject: ScreeningSubject;
  criteriaHref?: string | undefined;
  enabled?: boolean;
  /**
   * The explanation, when the caller has already asked for it (the record's card does,
   * so it can leave itself out when there is none). Without it the panel asks.
   */
  state?: ReturnType<typeof useExplanation>;
}) {
  const own = useExplanation(subject, enabled && given === undefined);
  const state = given ?? own;

  /* The API sent none: this person may not see scores here. Nothing is drawn. */
  if (state.hidden) return null;

  if (state.loading) {
    return (
      <div>
        <Skeleton className="h-24 w-full" />
        <span className="sr-only-focusable">Loading the explanation</span>
      </div>
    );
  }
  if (state.error || !state.explanation) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-body-sm text-ink">
          {state.error?.message ?? "The explanation could not be loaded."}
        </p>
        <Button variant="secondary" size="sm" onClick={state.reload}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <ExplanationView
      explanation={state.explanation}
      criteriaHref={criteriaHref}
      onRetryReading={state.canRetry ? state.retry : undefined}
    />
  );
}

/**
 * The same, behind a button on a queue row, fetched when somebody asks. A list of
 * two hundred should not carry two hundred explanations nobody opens.
 */
export function ExplanationDisclosure({
  subject,
  criteriaHref,
  label = "How this score was worked out",
}: {
  subject: ScreeningSubject;
  criteriaHref?: string | undefined;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const asked = useRef(false);
  const [enabled, setEnabled] = useState(false);
  const panelId = `explanation-${subject.kind}-${subject.id}`;
  const state = useExplanation(subject, enabled);

  /* Asked, and the API sent none: this person may not see scores here. The button
     that promised an explanation goes too, rather than opening onto nothing. */
  if (enabled && state.hidden) return null;

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next && !asked.current) {
            asked.current = true;
            setEnabled(true);
          }
        }}
        className="inline-flex items-center gap-1.5 rounded-md py-1 text-body-sm font-medium text-accent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
      >
        <ChevronDown
          aria-hidden="true"
          className={cn("size-4 transition-transform", open && "rotate-180")}
        />
        {open ? "Hide the explanation" : label}
      </button>
      <div id={panelId} hidden={!open} className="mt-2">
        {enabled && (
          <ExplanationPanel
            subject={subject}
            criteriaHref={criteriaHref}
            state={state}
          />
        )}
      </div>
    </div>
  );
}
