"use client";

import type { ReactNode } from "react";
import { Button, Disclosure } from "@/components/ui";
import { Fact, Facts, LedgerSection } from "@/components/ui/ledger";
import type {
  ApiClaim,
  ApiClaims,
  ApiEmployeeScore,
  ApiReviewFlag,
} from "@/lib/api/performance";
import { gapWords, onOutOf5, outOf5 } from "@/lib/performance/fairness-words";
import { useAutoReviewNote } from "@/lib/store/ai";
import { useReviewFlag } from "@/lib/store/performance";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateShort } from "@/lib/time";
import { cn } from "@/lib/cn";

/**
 * One score against what the record supports: how far apart they are, why that
 * might be, and what each side wrote. The Fairness tab of an appraisal and the
 * fairness check's list of people both show this.
 */
export function RecordCheck({
  cycleId,
  flag,
  claims: given,
  word,
  breakdown,
}: {
  cycleId: string;
  flag: ApiReviewFlag;
  /** Pass when the caller already holds them; otherwise they are fetched. */
  claims?: ApiClaims | null;
  /** What the server calls this score: "Meets Expectations". */
  word?: string | null | undefined;
  /** The way into the full breakdown, where there is one. */
  breakdown?: ReactNode;
}) {
  const fetched = useReviewFlag(cycleId, flag.employeeId, given === undefined);
  const claims = given === undefined ? fetched.claims : given;
  const flagged = flag.status === "below" || flag.status === "above";
  const sources = evidenceOf(flag);

  return (
    <div className="flex max-w-[45rem] flex-col gap-8">
      {flag.expectedBp === null ? (
        <p className="text-body-md text-body">
          Not enough evidence to compare this score with
        </p>
      ) : (
        <section>
          <h2 className="text-h3 text-ink">
            {flagged
              ? gapWords(flag.markBp, flag.expectedBp)
              : "In line with the evidence"}
          </h2>
          <GapBar
            scoreBp={flag.markBp}
            evidenceBp={flag.expectedBp}
            word={word}
            marked={flagged}
          />
        </section>
      )}

      {/* The manager saw this gap before sending and said why it stands. */}
      {claims?.manager.map(
        ({ author, markReason }) =>
          markReason && (
            <p
              key={author}
              className="-mt-4 text-body-sm leading-relaxed text-body"
            >
              <span className="font-medium text-ink">
                Why {author} kept their rating:
              </span>{" "}
              {markReason}
            </p>
          ),
      )}

      {flagged && <Note cycleId={cycleId} employeeId={flag.employeeId} />}

      {flagged && flag.patterns.length > 0 && (
        <LedgerSection title="Worth knowing">
          <ul className="flex flex-col gap-2 text-body-sm text-body">
            {flag.patterns.map((pattern) => (
              <li key={pattern.text}>{onOutOf5(pattern.text)}</li>
            ))}
          </ul>
        </LedgerSection>
      )}

      {/* Only the sources that have a figure. One with none is left out, not
          written as a line saying "none". */}
      {sources.length > 0 ? (
        <LedgerSection title="What the evidence says" action={breakdown}>
          <Facts>
            {sources.map((source) => (
              <Fact key={source.label} label={source.label}>
                <span className="mr-3 font-normal text-muted">
                  {source.from}
                </span>
                {outOf5(source.bp)}
              </Fact>
            ))}
          </Facts>
        </LedgerSection>
      ) : (
        breakdown && <div>{breakdown}</div>
      )}

      {hasWritten(claims) && (
        <Disclosure title="What each side wrote" dense region={false}>
          <Written person={flag} claims={claims} />
        </Disclosure>
      )}
    </div>
  );
}

/** The word for a score, where the server's own score is the figure on screen. */
export function wordFor(
  score: ApiEmployeeScore | null,
  markBp: number,
): string | null {
  return score !== null &&
    score.scoreBp !== null &&
    outOf5(score.scoreBp) === outOf5(markBp)
    ? score.bandLabel
    : null;
}

type Source = { label: string; from: string; bp: number };

function evidenceOf(flag: ApiReviewFlag): Source[] {
  const { objectives, peers, history } = flag.evidence;
  const found: (Source | null)[] = [
    objectives.scoreBp === null
      ? null
      : {
          label: "Objectives",
          from: `${String(objectives.agreed)} agreed, ${String(objectives.measured)} measured`,
          bp: objectives.scoreBp,
        },
    peers?.averageBp == null
      ? null
      : {
          label: "Peer feedback",
          from: `${String(peers.responses)} colleagues`,
          bp: peers.averageBp,
        },
    history
      ? {
          label: "Earlier periods",
          from:
            history.periods === 1
              ? "Last period"
              : `Average of ${String(history.periods)}`,
          bp: history.averageBp,
        }
      : null,
  ];
  return found.filter((source): source is Source => source !== null);
}

/* --------------------------------------------------------------- the picture */

const clamp = (n: number) => Math.min(Math.max(n, 0), 100);

/**
 * The score and the evidence on one line from 1 to 5. The stretch between them
 * is the gap, in the colour for "waiting" when it is wide enough to look at.
 */
export function GapBar({
  scoreBp,
  evidenceBp,
  word,
  marked = true,
}: {
  scoreBp: number;
  evidenceBp: number;
  word?: string | null | undefined;
  marked?: boolean;
}) {
  const score = clamp(scoreBp / 100);
  const evidence = clamp(evidenceBp / 100);
  const lo = Math.min(score, evidence);
  const hi = Math.max(score, evidence);
  return (
    <figure
      className="mt-12 mb-6 max-w-[36rem]"
      aria-label={`Given ${word ? `${word}, ` : ""}${outOf5(scoreBp)}. Evidence ${outOf5(evidenceBp)}.`}
    >
      <div aria-hidden="true" className="relative h-1.5 rounded-full bg-sunken">
        <span
          className={cn(
            "absolute inset-y-0 rounded-full",
            marked ? "bg-warning" : "bg-line-strong",
          )}
          style={{ left: `${String(lo)}%`, width: `${String(hi - lo)}%` }}
        />
        <Mark at={score} className="border-surface bg-ink" />
        <Mark at={evidence} className="border-accent-text bg-surface" />
        <Label at={score} className="bottom-4.5">
          Given{" "}
          <span className="font-semibold text-ink">
            {word && `${word} · `}
            {outOf5(scoreBp)}
          </span>
        </Label>
        <Label at={evidence} className="top-4.5">
          Evidence{" "}
          <span className="font-semibold text-ink">{outOf5(evidenceBp)}</span>
        </Label>
      </div>
    </figure>
  );
}

const Mark = ({ at, className }: { at: number; className: string }) => (
  <span
    className={cn(
      "absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2",
      className,
    )}
    style={{ left: `${String(at)}%` }}
  />
);

/** Hangs from its marker, and never runs past either end of the line. */
function Label({
  at,
  className,
  children,
}: {
  at: number;
  className: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "tabular absolute whitespace-nowrap text-body-sm text-muted",
        className,
      )}
      style={{
        left: `${String(at)}%`,
        transform: `translateX(-${String(at)}%)`,
      }}
    >
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ the note */

/** What might explain the gap, written by AI and always signed as such. */
function Note({
  cycleId,
  employeeId,
}: {
  cycleId: string;
  employeeId: string;
}) {
  const timeZone = useOrgTimezone();
  const state = useAutoReviewNote(cycleId, employeeId, true);
  const { outcome } = state;
  if (state.loading) {
    return (
      <div
        role="status"
        aria-label="Writing the summary"
        className="flex flex-col gap-2.5"
      >
        <span className="h-4 w-11/12 animate-pulse rounded bg-sunken" />
        <span className="h-4 w-2/3 animate-pulse rounded bg-sunken" />
      </div>
    );
  }
  const failure =
    state.error ?? (outcome && !outcome.available ? outcome.reason : null);
  if (failure) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-body-sm text-muted">{failure}</p>
        <Button variant="outline" size="sm" onClick={state.retry}>
          Try again
        </Button>
      </div>
    );
  }
  const note = outcome?.available ? outcome.suggestions[0] : undefined;
  if (!note) return null;
  const writtenAt = outcome?.available ? outcome.writtenAt : undefined;
  return (
    <section>
      <h3 className="text-body-md font-semibold text-ink">
        {onOutOf5(note.title)}
      </h3>
      <p className="mt-1.5 text-body-md leading-relaxed text-body">
        {onOutOf5(note.detail)}
      </p>
      <p className="mt-2 text-body-sm text-muted">
        Written by AI
        {writtenAt ? `, ${formatDateShort(writtenAt, timeZone)}` : ""}
      </p>
    </section>
  );
}

/* ------------------------------------------------------- what each side wrote */

const says = (claim: ApiClaim) =>
  claim.rating !== null || claim.summary !== null || claim.answers.length > 0;

const hasWritten = (claims: ApiClaims | null): claims is ApiClaims =>
  claims !== null &&
  (claims.manager.length > 0 ||
    (claims.employee !== null &&
      (says(claims.employee) || claims.employee.onFinalMark !== null)));

function Written({
  person,
  claims,
}: {
  person: ApiReviewFlag;
  claims: ApiClaims;
}) {
  const { employee } = claims;
  return (
    <div className="flex flex-col gap-6">
      {claims.manager.map((claim) => (
        <Claim
          key={claim.author}
          who={`${claim.author}, appraiser`}
          claim={claim}
        />
      ))}
      {employee && says(employee) && (
        <Claim who={`${person.firstName}, self-appraisal`} claim={employee} />
      )}
      {employee?.onFinalMark && (
        <p className="text-body-sm text-body">{employee.onFinalMark}</p>
      )}
    </div>
  );
}

function Claim({ who, claim }: { who: string; claim: ApiClaim }) {
  return (
    <div>
      <p className="text-body-sm text-muted">
        <span className="font-semibold text-ink">{who}</span>
        {claim.rating && ` · ${claim.rating}`}
      </p>
      {claim.summary && (
        <p className="mt-1.5 text-body-sm leading-relaxed text-body">
          {claim.summary}
        </p>
      )}
      {claim.answers.map((answer) => (
        <div key={answer.question} className="mt-3">
          <p className="text-body-sm text-muted">{answer.question}</p>
          <p className="mt-0.5 text-body-sm leading-relaxed text-body">
            {answer.answer}
          </p>
        </div>
      ))}
    </div>
  );
}
