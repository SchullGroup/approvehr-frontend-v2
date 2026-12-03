"use client";

import { useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Minus,
  Repeat,
  TrendingDown,
  UserRound,
  Users,
} from "lucide-react";
import { Button, ProgressMeter, Select, Spinner } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { LoadFailure } from "@/components/portal/load-failure";
import {
  exactPct,
  pointsWord,
  wholePct,
} from "@/components/performance/record-check";
import type {
  ReviewCycleStage,
  ApiClaim,
  ApiClaims,
  ApiReviewFlag,
  ApiReviewFlags,
} from "@/lib/api/performance";
import { useAutoReviewNote } from "@/lib/store/ai";
import { useReviewFlag } from "@/lib/store/performance";
import { cn } from "@/lib/cn";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateShort } from "@/lib/time";
import { BreakdownModal } from "./breakdown-modal";
import { FlagActions } from "./flag-actions";
import { GapBar } from "./visuals";

export function flaggedCount(flags: ApiReviewFlags | null) {
  return flags ? flags.counts.below + flags.counts.above : 0;
}

const role = (p: ApiReviewFlag) =>
  [p.jobTitle, p.department].filter(Boolean).join(" · ") || "No role on file";

export function PeopleToReview({
  cycleId,
  flags,
  loading,
  error,
  reload,
  stage,
}: {
  cycleId: string;
  flags: ApiReviewFlags | null;
  loading: boolean;
  error: Error | null;
  reload: () => void;
  stage: ReviewCycleStage | null;
}) {
  const [index, setIndex] = useState(0);
  const detail = useRef<HTMLDivElement>(null);

  if (error) {
    return (
      <LoadFailure
        subject="the people to review"
        error={error}
        onRetry={reload}
      />
    );
  }
  if (!flags) {
    return loading ? (
      <p className="flex items-center gap-2 py-8 text-body-sm text-muted">
        <Spinner size="sm" />
        Comparing scores with the evidence
      </p>
    ) : null;
  }

  const queue = flags.people.filter(
    (p) => p.status === "below" || p.status === "above",
  );
  if (!queue.length) {
    return <p className="py-8 text-body-md text-body">Nobody to review.</p>;
  }

  const at = Math.min(index, queue.length - 1);
  const person = queue[at]!;
  const go = (next: number) => {
    setIndex(next);
    if (window.matchMedia("(max-width: 1023px)").matches)
      requestAnimationFrame(() =>
        detail.current?.scrollIntoView({ behavior: "smooth" }),
      );
  };

  return (
    <div className="grid pt-2 lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-14">
      <nav
        aria-label="People to review"
        className="hidden lg:sticky lg:top-6 lg:block lg:self-start"
      >
        {(["below", "above"] as const).map((dir) => {
          const people = queue.filter((p) => p.status === dir);
          if (!people.length) return null;
          return (
            <div key={dir} className="mb-6">
              <h3 className="mb-2 px-2.5 text-meta font-semibold uppercase tracking-wide text-muted">
                {dir === "below" ? "Marked lower" : "Marked higher"}
              </h3>
              <ol className="space-y-1">
                {people.map((p) => {
                  const k = queue.indexOf(p);
                  return (
                    <li key={p.employeeId}>
                      <button
                        type="button"
                        onClick={() => go(k)}
                        aria-current={k === at ? "true" : undefined}
                        className={cn(
                          "flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2.5 text-left text-body-sm transition-colors",
                          k === at
                            ? "bg-sunken font-medium text-ink"
                            : "text-body hover:bg-canvas",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <Decided person={p} />
                          <span className="truncate">{p.name}</span>
                        </span>
                        {p.gapBp !== null && <Gap bp={p.gapBp} />}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
        {flags.counts.unclear > 0 && (
          <p className="px-2.5 text-meta text-muted">
            {flags.counts.unclear} can’t be checked yet (not enough evidence)
          </p>
        )}
      </nav>

      <div ref={detail} className="min-w-0 scroll-mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <span className="hidden text-body-sm text-muted lg:inline">
            {at + 1} of {queue.length} to review · {flags.counts.decided}{" "}
            decided
            {flags.counts.waiting > 0
              ? `, ${String(flags.counts.waiting)} waiting on a manager`
              : ""}
          </span>
          <div className="min-w-0 flex-1 lg:hidden">
            <Select
              aria-label="Jump to a person"
              value={String(at)}
              onChange={(event) => go(Number(event.target.value))}
            >
              {queue.map((p, k) => (
                <option key={p.employeeId} value={String(k)}>
                  {`${String(k + 1)} of ${String(queue.length)} · ${p.name}`}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={at === 0}
              onClick={() => go(at - 1)}
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              <span className="max-sm:sr-only">Previous</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={at === queue.length - 1}
              onClick={() => go(at + 1)}
            >
              <span className="max-sm:sr-only">Next</span>
              <ArrowRight aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </div>
        <Person
          key={person.employeeId}
          cycleId={cycleId}
          person={person}
          stage={stage}
          onChanged={reload}
        />
      </div>
    </div>
  );
}

// A tick for a decided mark and a clock for one back with the manager; nothing while open.
function Decided({ person }: { person: ApiReviewFlag }) {
  const state = person.resolution?.state;
  if (state === "stands" || state === "moved")
    return (
      <CheckCircle2
        aria-label="Decided"
        className="size-4 shrink-0 text-success-text"
      />
    );
  if (state === "waiting")
    return (
      <Clock
        aria-label="Waiting on the manager"
        className="size-4 shrink-0 text-muted"
      />
    );
  return null;
}

function Gap({ bp }: { bp: number }) {
  const width = Math.min(100, (Math.abs(bp) / 100 / 30) * 100);
  return (
    <span className="flex shrink-0 items-center gap-2">
      <span
        aria-hidden="true"
        className="relative h-1.5 w-10 rounded-full bg-sunken"
      >
        <span
          className={cn(
            "absolute inset-y-0 rounded-full bg-warning",
            bp < 0 ? "right-1/2" : "left-1/2",
          )}
          style={{ width: `${String(width / 2)}%` }}
        />
      </span>
      <span className="w-5 text-right text-meta font-semibold tabular-nums text-warning-text">
        {Math.round(Math.abs(bp) / 100)}
        <span className="sr-only">
          {" "}
          points {bp < 0 ? "below" : "above"} the evidence
        </span>
      </span>
    </span>
  );
}

function Person({
  cycleId,
  person,
  stage,
  onChanged,
}: {
  cycleId: string;
  person: ApiReviewFlag;
  stage: ReviewCycleStage | null;
  onChanged: () => void;
}) {
  const note = useAutoReviewNote(cycleId, person.employeeId, true);
  const timeZone = useOrgTimezone();
  const { claims } = useReviewFlag(cycleId, person.employeeId, true);
  const summary = note.outcome?.available
    ? note.outcome.suggestions[0]
    : undefined;
  const writtenAt = note.outcome?.available
    ? note.outcome.writtenAt
    : undefined;
  const failure =
    note.error ??
    (note.outcome && !note.outcome.available ? note.outcome.reason : null);
  const hasClaims =
    !!claims &&
    (claims.manager.length > 0 ||
      (!!claims.employee &&
        (claims.employee.rating !== null ||
          claims.employee.summary !== null ||
          claims.employee.answers.length > 0)));
  const [shown, setShown] = useState(false);
  const [breakdownOpen, setBreakdownOpen] = useState(false);

  return (
    <article className="pt-4">
      <h2 className="text-h3 text-ink">{person.name}</h2>
      <p className="mt-1 text-body-sm text-muted">{role(person)}</p>

      <Headline person={person} />
      {person.expectedBp !== null && (
        <GapBar markBp={person.markBp} expectedBp={person.expectedBp} />
      )}

      {(note.loading || summary || failure) && (
        <section className="mt-8 max-w-[72ch]">
          {note.loading ? (
            <div
              className="flex flex-col gap-2.5"
              aria-label="Writing the summary"
            >
              <span className="h-4 w-11/12 animate-pulse rounded bg-sunken" />
              <span className="h-4 w-2/3 animate-pulse rounded bg-sunken" />
            </div>
          ) : summary ? (
            <>
              <p className="flex items-center gap-1.5 text-body-md font-semibold text-ink">
                {summary.title}
                <InfoTooltip
                  label="Who wrote this"
                  text={
                    writtenAt
                      ? `Written by AI, ${formatDateShort(writtenAt, timeZone)}.`
                      : "Written by AI."
                  }
                />
              </p>
              <p className="mt-1.5 text-body-md text-body">{summary.detail}</p>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-body-sm text-muted">{failure}</p>
              <Button variant="secondary" size="sm" onClick={note.retry}>
                Try again
              </Button>
            </div>
          )}
        </section>
      )}

      <FlagActions
        cycleId={cycleId}
        person={person}
        stage={stage}
        onChanged={onChanged}
      />
      <div className="mt-4">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setBreakdownOpen(true)}
        >
          See the breakdown
        </Button>
        <BreakdownModal
          cycleId={cycleId}
          employeeId={person.employeeId}
          name={person.name}
          open={breakdownOpen}
          onClose={() => setBreakdownOpen(false)}
        />
      </div>

      <Evidence person={person} />

      {hasClaims && claims && (
        <section className="mt-8 border-t border-line pt-5">
          <button
            type="button"
            onClick={() => setShown(!shown)}
            aria-expanded={shown}
            className="flex items-center gap-1 text-body-sm font-medium text-accent-text hover:underline"
          >
            {shown ? "Hide what each side wrote" : "See what each side wrote"}
            {shown ? (
              <ChevronUp aria-hidden="true" className="size-3.5" />
            ) : (
              <ChevronDown aria-hidden="true" className="size-3.5" />
            )}
          </button>
          {shown && <Written person={person} claims={claims} />}
        </section>
      )}
    </article>
  );
}

/** One plain sentence: who is marked how far from what the evidence supports. */
function Headline({ person }: { person: ApiReviewFlag }) {
  if (person.gapBp === null || person.expectedBp === null)
    return (
      <p className="mt-6 text-h3 text-ink">
        Marked {wholePct(person.markBp)}, with no evidence to compare it to
      </p>
    );
  return (
    <p
      className="mt-6 text-h3 text-ink sm:text-h2"
      title={`${exactPct(person.markBp)} given, ${exactPct(person.expectedBp)} from the evidence`}
    >
      Marked{" "}
      <span className="text-warning-text">{pointsWord(person.gapBp)}</span>{" "}
      {person.gapBp < 0 ? "below" : "above"} the evidence
    </p>
  );
}

const PATTERN_ICON = {
  group: Users,
  manager: UserRound,
  drop: TrendingDown,
  flat: Minus,
  managerChanged: Repeat,
} as const;

/** What the mark rests on, and the patterns that might explain the gap. */
function Evidence({ person }: { person: ApiReviewFlag }) {
  const { objectives, peers, history } = person.evidence;
  const rows: {
    label: string;
    bp: number | null;
    sub: string;
  }[] = [
    {
      label: "Objectives",
      bp: objectives.scoreBp,
      sub:
        objectives.agreed + objectives.measured === 0
          ? "None set"
          : `${String(objectives.agreed)} agreed, ${String(objectives.measured)} measured`,
    },
    {
      label: "Peer feedback",
      bp: peers?.averageBp ?? null,
      sub:
        peers?.averageBp != null
          ? `${String(peers.responses)} colleagues`
          : "Not enough responses",
    },
    {
      label: "Earlier periods",
      bp: history?.averageBp ?? null,
      sub: history ? `Average of ${String(history.periods)}` : "No history",
    },
  ];
  const shown = rows.filter((r) => r.bp !== null);

  if (!shown.length && !person.patterns.length) return null;

  return (
    <div className="mt-10 grid gap-8 border-t border-line pt-8 lg:grid-cols-2">
      {shown.length > 0 && (
        <section>
          <h3 className="mb-4 text-body-sm font-semibold text-ink">
            What the evidence says
          </h3>
          <div className="flex flex-col gap-4">
            {shown.map((r) => (
              <ProgressMeter
                key={r.label}
                size="sm"
                label={r.label}
                value={r.bp ?? 0}
                max={10000}
                valueLabel={
                  <>
                    <span className="text-ink" title={exactPct(r.bp ?? 0)}>
                      {wholePct(r.bp ?? 0)}
                    </span>
                    <span className="ml-2 text-meta text-faint">{r.sub}</span>
                  </>
                }
              />
            ))}
          </div>
        </section>
      )}
      {person.patterns.length > 0 && (
        <section>
          <h3 className="mb-4 text-body-sm font-semibold text-ink">
            Worth knowing
          </h3>
          <ul className="flex flex-col gap-3">
            {person.patterns.map((p) => {
              const Icon =
                PATTERN_ICON[p.kind as keyof typeof PATTERN_ICON] ?? Users;
              return (
                <li
                  key={p.text}
                  className="flex items-start gap-2.5 text-body-sm text-body"
                >
                  <Icon
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-warning-text"
                  />
                  {p.text}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function Written({
  person,
  claims,
}: {
  person: ApiReviewFlag;
  claims: ApiClaims;
}) {
  const employee = claims.employee;
  const selfWritten =
    !!employee &&
    (employee.rating !== null ||
      employee.summary !== null ||
      employee.answers.length > 0);
  return (
    <div className="mt-6 max-w-[72ch]">
      {claims.manager.map((claim) => (
        <Claim
          key={claim.author}
          who={`${claim.author}, manager`}
          claim={claim}
        />
      ))}
      {employee && selfWritten && (
        <Claim who={`${person.firstName}, self-review`} claim={employee} />
      )}
      {employee?.onFinalMark && (
        <p className="text-body-sm text-body">{employee.onFinalMark}</p>
      )}
    </div>
  );
}

function Claim({ who, claim }: { who: string; claim: ApiClaim }) {
  return (
    <div className="mb-6 last:mb-0">
      <p className="text-body-sm text-muted">
        <span className="font-medium text-ink">{who}</span>
        {claim.rating && ` · ${claim.rating}`}
      </p>
      {claim.summary && (
        <blockquote className="mt-2 border-l-2 border-line-strong pl-3 text-body-sm text-ink">
          {claim.summary}
        </blockquote>
      )}
      {claim.answers.map((answer) => (
        <figure key={answer.question} className="mt-3">
          <figcaption className="text-meta text-muted">
            {answer.question}
          </figcaption>
          <blockquote className="mt-1 border-l-2 border-line-strong pl-3 text-body-sm text-ink">
            {answer.answer}
          </blockquote>
        </figure>
      ))}
    </div>
  );
}
