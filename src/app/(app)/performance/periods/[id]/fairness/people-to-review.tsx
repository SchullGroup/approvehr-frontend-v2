"use client";

import { useCallback, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import {
  ApprovalMark,
  Avatar,
  Button,
  ButtonLink,
  EmptyState,
  LoadState,
  useToast,
} from "@/components/ui";
import { StatusLine, type StatusTone } from "@/components/ui/ledger";
import { RecordCheck, wordFor } from "@/components/performance/record-check";
import { useArrival, type FrameProps } from "@/components/queue/detail-parts";
import type {
  ApiReviewFlag,
  ApiReviewFlags,
  ReviewCycleStage,
} from "@/lib/api/performance";
import { cn } from "@/lib/cn";
import { gapOutOf5 } from "@/lib/performance/fairness-words";
import { useEmployeeScore } from "@/lib/store/performance";
import { useHeld } from "@/lib/use-held";
import { BreakdownModal } from "./breakdown-modal";
import { FlagActions, FlagDecision, type FlagOutcome } from "./flag-actions";

/** Everybody whose score sits away from the evidence, decided or not. */
export function flaggedCount(flags: ApiReviewFlags | null) {
  return flags ? flags.counts.below + flags.counts.above : 0;
}

const NOW: Record<FlagOutcome, { words: string; tone: StatusTone }> = {
  approved: { words: "Approved", tone: "good" },
  changed: { words: "Score changed", tone: "good" },
  "sent back": { words: "Sent back", tone: "waiting" },
};

const OUTCOME: Record<string, FlagOutcome> = {
  stands: "approved",
  moved: "changed",
  waiting: "sent back",
};

const onPhone = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(max-width: 63.99rem)").matches;

/**
 * The scores that sit away from the evidence, one after another. Deciding one
 * opens the next, and the ones with an answer stay below for anybody who wants
 * to see it or take it back.
 */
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
  const toast = useToast();
  /* A decision reads the list again, and it must not blink away while it does. */
  const held = useHeld(flags, flags !== null);
  const [openId, setOpenId] = useState<string | null>(null);
  /* What this reader has just decided, until the list read after it says so. */
  const [answered, setAnswered] = useState<Record<string, FlagOutcome>>({});

  const outcomeOf = (person: ApiReviewFlag): FlagOutcome | null =>
    OUTCOME[person.resolution?.state ?? "open"] ??
    answered[person.employeeId] ??
    null;

  const queue = (held?.people ?? []).filter(
    (one) => one.status === "below" || one.status === "above",
  );
  const waiting = queue.filter((one) => outcomeOf(one) === null);
  const groups = [
    {
      name: "Below the evidence",
      people: waiting.filter((one) => one.status === "below"),
    },
    {
      name: "Above the evidence",
      people: waiting.filter((one) => one.status === "above"),
    },
    { name: "Decided", people: queue.filter((one) => outcomeOf(one) !== null) },
  ].filter((group) => group.people.length > 0);
  const opened = queue.find((one) => one.employeeId === openId) ?? null;
  const current = opened ?? waiting[0] ?? null;

  const focusNext = useRef(false);
  const claimFocus = useCallback(() => {
    const asked = focusNext.current;
    focusNext.current = false;
    return asked;
  }, []);

  const decided = (person: ApiReviewFlag, outcome: FlagOutcome) => {
    const at = waiting.indexOf(person);
    const next = waiting[at + 1] ?? waiting[at - 1] ?? null;
    setAnswered((was) => ({ ...was, [person.employeeId]: outcome }));
    focusNext.current = true;
    setOpenId(next?.employeeId ?? null);
    reload();
    /* On a phone the list that shows it is a tap away. Sending back says so
       itself, wherever it is done from. */
    if (onPhone() && outcome !== "sent back") {
      toast.push({
        title: `${person.firstName}: ${NOW[outcome].words.toLowerCase()}`,
        tone: "success",
      });
    }
  };

  const reopened = (person: ApiReviewFlag) => {
    setAnswered((was) =>
      Object.fromEntries(
        Object.entries(was).filter(([id]) => id !== person.employeeId),
      ),
    );
    setOpenId(person.employeeId);
    reload();
  };

  return (
    <LoadState
      loading={loading}
      error={error}
      subject="the people to review"
      onRetry={reload}
      hasData={held !== null}
      skeleton="detail"
    >
      {held && queue.length === 0 ? (
        <EmptyState
          title={
            held.counts.matches > 0
              ? "Every score matches the evidence"
              : held.counts.unclear > 0
                ? "Too little evidence to check anybody yet"
                : "No scores yet"
          }
          {...(held.counts.matches > 0 && held.counts.unclear > 0
            ? { description: unclearWords(held.counts.unclear) }
            : {})}
        />
      ) : held ? (
        <div className="flex flex-col pt-4 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10">
          <nav
            aria-label="People to review"
            className={cn(
              "flex flex-col gap-6 max-lg:-mx-3 lg:sticky lg:top-20 lg:self-start",
              opened && "max-lg:hidden",
            )}
          >
            {groups.map((group) => (
              <section key={group.name} aria-label={group.name}>
                <h2 className="mb-1.5 px-3 text-body-sm font-semibold text-muted">
                  {group.name}
                </h2>
                <ul className="flex flex-col gap-0.5">
                  {group.people.map((person) => (
                    <li key={person.employeeId}>
                      <Row
                        person={person}
                        outcome={outcomeOf(person)}
                        current={person === current}
                        onOpen={() => {
                          focusNext.current = true;
                          setOpenId(person.employeeId);
                        }}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {held.counts.unclear > 0 && (
              <p className="px-3 text-body-sm text-muted">
                {unclearWords(held.counts.unclear)}
              </p>
            )}
          </nav>

          <div
            className={cn(
              "flex min-w-0 flex-col lg:min-h-[60dvh] lg:border-l lg:border-line lg:pl-10",
              !current && "max-lg:order-first",
              current && !opened && "max-lg:hidden",
            )}
          >
            {current ? (
              <Person
                key={current.employeeId}
                cycleId={cycleId}
                person={current}
                stage={stage}
                settled={outcomeOf(current) !== null}
                onBack={() => setOpenId(null)}
                claimFocus={claimFocus}
                onDecided={(outcome) => decided(current, outcome)}
                onReopened={() => reopened(current)}
              />
            ) : (
              <Rest cycleId={cycleId} claimFocus={claimFocus} />
            )}
          </div>
        </div>
      ) : null}
    </LoadState>
  );
}

const unclearWords = (count: number) =>
  `${String(count)} ${count === 1 ? "person has" : "people have"} too little evidence to check`;

function Row({
  person,
  outcome,
  current,
  onOpen,
}: {
  person: ApiReviewFlag;
  outcome: FlagOutcome | null;
  current: boolean;
  onOpen: () => void;
}) {
  const gap =
    person.expectedBp === null
      ? null
      : Math.abs(gapOutOf5(person.markBp, person.expectedBp)).toFixed(1);
  return (
    <button
      type="button"
      onClick={onOpen}
      {...(current ? { "aria-current": "true" as const } : {})}
      className={cn(
        "flex w-full min-w-0 items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
        current ? "lg:bg-accent-soft" : "hover:bg-canvas active:bg-sunken",
      )}
    >
      <Avatar name={person.name} employeeId={person.employeeId} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-sm font-medium text-ink">
          {person.name}
        </span>
        {outcome && (
          <StatusLine tone={NOW[outcome].tone} className="text-muted">
            {NOW[outcome].words}
          </StatusLine>
        )}
      </span>
      {gap !== null && !outcome && (
        <span className="tabular text-body-sm text-muted">
          {gap}
          <span className="sr-only">
            {" "}
            {person.status === "below" ? "below" : "above"} the evidence
          </span>
        </span>
      )}
    </button>
  );
}

function Person({
  cycleId,
  person,
  stage,
  settled,
  onBack,
  claimFocus,
  onDecided,
  onReopened,
}: FrameProps & {
  cycleId: string;
  person: ApiReviewFlag;
  stage: ReviewCycleStage | null;
  settled: boolean;
  onDecided: (outcome: FlagOutcome) => void;
  onReopened: () => void;
}) {
  const heading = useArrival(claimFocus);
  const { score } = useEmployeeScore(cycleId, person.employeeId, true);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const about = [
    person.jobTitle,
    person.department,
    person.managerName ? `Reports to ${person.managerName}` : null,
  ].filter(Boolean);

  return (
    <>
      <article className="motion-swap-in flex flex-1 flex-col gap-7 pb-8">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="-ml-1 mb-3 inline-flex min-h-11 items-center gap-1 rounded-md pr-2 text-body-sm font-medium text-muted lg:hidden"
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
            Back
          </button>
          <div className="flex items-center gap-3">
            <Avatar
              name={person.name}
              employeeId={person.employeeId}
              size="md"
            />
            <div className="min-w-0">
              <h2
                ref={heading}
                tabIndex={-1}
                className="text-body-lg font-semibold text-ink outline-none"
              >
                {person.name}
              </h2>
              {about.length > 0 && (
                <p className="text-body-sm text-muted">{about.join(" · ")}</p>
              )}
            </div>
          </div>
        </div>

        <FlagDecision
          cycleId={cycleId}
          person={person}
          stage={stage}
          onReopened={onReopened}
        />

        <RecordCheck
          cycleId={cycleId}
          flag={person}
          word={wordFor(score, person.markBp)}
          breakdown={
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBreakdownOpen(true)}
            >
              See the breakdown
            </Button>
          }
        />
        <BreakdownModal
          cycleId={cycleId}
          employeeId={person.employeeId}
          name={person.name}
          open={breakdownOpen}
          onClose={() => setBreakdownOpen(false)}
        />
      </article>
      {!settled && (
        <FlagActions
          cycleId={cycleId}
          person={person}
          stage={stage}
          onDecided={onDecided}
        />
      )}
    </>
  );
}

/** Nothing left to decide, and where to go with that. */
function Rest({
  cycleId,
  claimFocus,
}: {
  cycleId: string;
  claimFocus: FrameProps["claimFocus"];
}) {
  const heading = useArrival(claimFocus);
  return (
    <div className="motion-swap-in flex flex-1 flex-col items-center justify-center py-12 text-center">
      <ApprovalMark state="done" size={124} />
      <h2
        ref={heading}
        tabIndex={-1}
        className="mt-7 text-h3 text-balance text-ink outline-none"
      >
        Every score has an answer
      </h2>
      <div className="mt-6">
        <ButtonLink href={`/performance/periods/${cycleId}`} variant="accent">
          Go to the period
        </ButtonLink>
      </div>
    </div>
  );
}
