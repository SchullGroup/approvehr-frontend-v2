"use client";

import { useMemo, useState } from "react";
import { Lock } from "lucide-react";
import {
  ApprovalMark,
  Avatar,
  Button,
  Callout,
  Disclosure,
  Drawer,
  EmptyState,
  Field,
  LoadState,
  Modal,
  SuccessMoment,
  Textarea,
  TextLink,
} from "@/components/ui";
import { LedgerHead, StatusLine } from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  BigChoice,
  WizardLink,
  WizardShell,
} from "@/components/performance/wizard-shell";
import { ApiError } from "@/lib/api/client";
import {
  PERFORMANCE_AXIS_LABELS,
  POTENTIAL_REASON_MIN,
  scoreWords,
  type ApiNineBox,
  type ApiNineBoxCell,
  type ApiNineBoxPerson,
  type ApiPerformanceAxis,
  type ApiPotentialLevel,
} from "@/lib/api/performance";
import { useCan } from "@/lib/permissions";
import { useCycleMutations, useNineBox } from "@/lib/store/performance";
import { scoreHeadline } from "@/lib/performance/score-wording";
import { cn } from "@/lib/cn";

/**
 * The talent map: who is ready for more, who to grow, who needs a conversation.
 *
 * It crosses two things: across, how they did this period, from their mark; up,
 * how far they could go, which is their manager's judgement and is asked at the
 * end of the manager's review so the map fills itself as reviews are sent.
 * Neither half is worked out from the other, and a person missing a half is not
 * placed at the bottom: they are listed as not on the map yet.
 *
 * The grid is the page: one frame, nine places. A place shows its name, a count
 * and the faces in it, and opens who they are and the one thing worth doing
 * about it. Placing the people who are not on it yet is the page's one button.
 */

const AXES: readonly ApiPerformanceAxis[] = ["BELOW", "MEETS", "EXCEEDS"];
const LEVELS: readonly ApiPotentialLevel[] = ["HIGH", "MEDIUM", "LOW"];

const POTENTIAL_CHOICES: { level: ApiPotentialLevel; label: string }[] = [
  { level: "HIGH", label: "Ready for a bigger role" },
  { level: "MEDIUM", label: "Could grow in this role" },
  { level: "LOW", label: "Happy where they are" },
];

const AXIS_WORDS: Record<ApiPerformanceAxis, string> = {
  BELOW: "Below what was agreed",
  MEETS: "Meets what was agreed",
  EXCEEDS: "Above what was agreed",
};

const ROW_WORDS: Record<ApiPotentialLevel, string> = {
  HIGH: "Ready for a bigger role",
  MEDIUM: "Could grow here",
  LOW: "Happy in their role",
};

/** The one next step worth taking for a cell, where there is one. */
const CELL_NEXT: Record<string, string> = {
  HIGH_EXCEEDS: "Plan their next role",
  HIGH_MEETS: "Give them a stretch goal",
  HIGH_BELOW: "Find out what is in the way",
  MEDIUM_EXCEEDS: "Talk about growth",
  MEDIUM_BELOW: "Agree what changes",
  LOW_EXCEEDS: "Make sure they stay",
  LOW_BELOW: "Book the conversation",
};

export function NineBoxScreen({ cycleId }: { cycleId: string }) {
  const canSeeCompany = useCan("EDIT_RECORDS");
  const detail = useNineBox(cycleId, canSeeCompany);
  const [open, setOpen] = useState<ApiNineBoxCell | null>(null);
  const [placing, setPlacing] = useState<ApiNineBoxPerson | null>(null);
  const [filling, setFilling] = useState(false);

  const cycle = detail.cycle;
  const grid = detail.grid;
  const toPlace = grid?.unplaced.noPotential ?? [];

  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/performance", label: "Performance" },
          {
            href: `/performance/periods/${cycleId}`,
            label: cycle?.name ?? "Appraisal period",
          },
        ]}
        title="Talent map"
        {...(canSeeCompany && toPlace.length > 0
          ? {
              action: (
                <Button variant="accent" onClick={() => setFilling(true)}>
                  {toPlace.length === 1
                    ? "Place 1 person"
                    : `Place ${String(toPlace.length)} people`}
                </Button>
              ),
            }
          : {})}
      />
      <PageBody>
        {!canSeeCompany ? (
          <EmptyState
            plain
            icon={<Lock aria-hidden="true" />}
            title="Not available to you"
            description="The talent map covers everyone in the company, so it is only open to people who can see every employee's record."
          />
        ) : !detail.available ? (
          <Callout tone="info" title="This needs a connection to the server">
            {detail.refusal}
          </Callout>
        ) : detail.error || detail.loading || !grid ? (
          <LoadState
            loading={detail.loading}
            error={detail.error}
            subject="the talent map"
            onRetry={detail.reload}
            skeleton="detail"
          >
            {null}
          </LoadState>
        ) : (
          <div className="flex flex-col gap-8">
            <Lead grid={grid} />
            <Map grid={grid} onOpen={setOpen} />
            <NotOnTheMap grid={grid} cycleId={cycleId} />
          </div>
        )}
      </PageBody>

      <Drawer
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open?.label ?? ""}
        {...(open && CELL_NEXT[open.box]
          ? { description: CELL_NEXT[open.box] }
          : {})}
      >
        {open && (
          <ul className="divide-y divide-line">
            {open.people.map((person) => (
              <li
                key={person.employeeId}
                className="flex items-center gap-3 py-3 first:pt-0"
              >
                <Avatar
                  name={person.employeeName}
                  employeeId={person.employeeId}
                  size="sm"
                />
                <div className="min-w-0 flex-1 text-body-sm">
                  <TextLink
                    href={`/performance/periods/${cycleId}/people/${person.employeeId}`}
                  >
                    {person.employeeName}
                  </TextLink>
                  <p className="text-muted">{person.jobTitle}</p>
                  {person.scoreBp !== null && (
                    <p className="text-body">
                      {scoreHeadline(scoreWords(person) ?? "")}
                    </p>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Move ${person.employeeName}`}
                  onClick={() => {
                    setOpen(null);
                    setPlacing(person);
                  }}
                >
                  Move
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Drawer>

      {placing && (
        <PlaceDialog
          key={placing.employeeId}
          cycleId={cycleId}
          person={placing}
          onClose={() => setPlacing(null)}
          onDone={() => {
            setPlacing(null);
            detail.reload();
          }}
        />
      )}

      {filling && grid && (
        <PlaceThem
          cycleId={cycleId}
          people={toPlace}
          onClose={() => {
            setFilling(false);
            detail.reload();
          }}
        />
      )}
    </>
  );
}

/** How many are on it, and what is left before it covers everybody. */
function Lead({ grid }: { grid: ApiNineBox }) {
  const placed = grid.cells.reduce((sum, cell) => sum + cell.people.length, 0);
  const toPlace = grid.unplaced.noPotential.length;
  return (
    <LedgerHead
      title="On the map"
      figure={
        <p className="tabular text-h2 font-semibold text-ink">
          {placed === 1 ? "1 person" : `${String(placed)} people`}
        </p>
      }
      subline={
        toPlace > 0 ? (
          <StatusLine tone="waiting">{toPlace} still to place</StatusLine>
        ) : (
          <StatusLine tone="good">Everyone with a score is placed</StatusLine>
        )
      }
    />
  );
}

/** One frame for all nine, with a line between them: nine boxes read as nine unrelated things. */
function Map({
  grid,
  onOpen,
}: {
  grid: ApiNineBox;
  onOpen: (cell: ApiNineBoxCell) => void;
}) {
  const cellFor = useMemo(() => {
    const map = new globalThis.Map<string, ApiNineBoxCell>();
    for (const cell of grid.cells) map.set(cell.box, cell);
    return map;
  }, [grid.cells]);

  return (
    <div className="grid grid-cols-3 border-b border-line sm:grid-cols-[auto_repeat(3,minmax(0,1fr))]">
      <span aria-hidden="true" className="max-sm:hidden" />
      {AXES.map((axis) => (
        <p
          key={axis}
          className="pr-2 pb-3 text-body-sm text-muted sm:px-4"
          title={PERFORMANCE_AXIS_LABELS[axis]}
        >
          {AXIS_WORDS[axis]}
        </p>
      ))}
      {LEVELS.map((level) => (
        <Row key={level} level={level} cellFor={cellFor} onOpen={onOpen} />
      ))}
    </div>
  );
}

function Row({
  level,
  cellFor,
  onOpen,
}: {
  level: ApiPotentialLevel;
  cellFor: globalThis.Map<string, ApiNineBoxCell>;
  onOpen: (cell: ApiNineBoxCell) => void;
}) {
  return (
    <>
      {/* Above its row on a phone, where there is no room beside it. */}
      <p className="border-t border-line text-body-sm text-muted max-sm:col-span-3 max-sm:py-3 sm:flex sm:w-32 sm:items-center sm:pr-4">
        {ROW_WORDS[level]}
      </p>
      {AXES.map((axis) => {
        const cell = cellFor.get(`${level}_${axis}`);
        const box = cn(
          "flex min-h-24 min-w-0 flex-col justify-between gap-3 border-t border-line p-3 text-left sm:min-h-32 sm:p-4",
          axis === "BELOW" ? "sm:border-l" : "border-l",
          axis === "EXCEEDS" && "sm:border-r",
          /* The one place worth finding first: ready for more, and showing it. */
          level === "HIGH" && axis === "EXCEEDS" && "bg-accent-soft",
        );
        if (!cell) return <div key={axis} className={box} />;
        /* An empty place has nothing to open, so it is not a button. */
        if (cell.people.length === 0) {
          return (
            <div key={axis} className={box}>
              <span className="text-body-sm text-muted">{cell.label}</span>
            </div>
          );
        }
        return (
          <button
            key={axis}
            type="button"
            onClick={() => onOpen(cell)}
            aria-label={`${cell.label}, ${String(cell.people.length)} ${cell.people.length === 1 ? "person" : "people"}`}
            className={cn(
              box,
              "transition-colors hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2",
            )}
          >
            <span className="text-body-sm font-medium text-ink">
              {cell.label}
            </span>
            <span className="flex items-center justify-between gap-2">
              <span className="tabular text-h4 font-semibold text-ink">
                {cell.people.length}
              </span>
              <span className="hidden -space-x-1 sm:flex">
                {cell.people.slice(0, 4).map((person) => (
                  <Avatar
                    key={person.employeeId}
                    name={person.employeeName}
                    employeeId={person.employeeId}
                    size="sm"
                    className="ring-2 ring-surface"
                  />
                ))}
              </span>
            </span>
          </button>
        );
      })}
    </>
  );
}

/** People who cannot be placed yet because they have no score, kept to one quiet line. */
function NotOnTheMap({ grid, cycleId }: { grid: ApiNineBox; cycleId: string }) {
  const waiting = [...grid.unplaced.noPerformance, ...grid.unplaced.neither];
  if (waiting.length === 0) return null;
  return (
    <Disclosure
      title={`No score yet, so not on the map (${String(waiting.length)})`}
      level={2}
      dense
    >
      <ul className="grid gap-x-10 gap-y-2 text-body-sm sm:grid-cols-2 lg:grid-cols-3">
        {waiting.map((person) => (
          <li key={person.employeeId}>
            <TextLink
              href={`/performance/periods/${cycleId}/people/${person.employeeId}`}
            >
              {person.employeeName}
            </TextLink>
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}

/**
 * Place the people who are not on the map yet, one at a time.
 *
 * A name, how they did, and three large answers. Choosing one saves it and moves
 * to the next person. "Ready for a bigger role" asks for a sentence first,
 * because that is the answer a promotion is decided from.
 */
function PlaceThem({
  cycleId,
  people,
  onClose,
}: {
  cycleId: string;
  people: ApiNineBoxPerson[];
  onClose: () => void;
}) {
  const mutations = useCycleMutations();
  const [queue] = useState(people);
  const [at, setAt] = useState(0);
  const [skipped, setSkipped] = useState(0);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const person = queue[at];
  const moveOn = () => {
    setAsking(false);
    setReason("");
    setError(null);
    setAt(at + 1);
  };

  const place = async (level: ApiPotentialLevel, why?: string) => {
    if (!person) return;
    setBusy(true);
    setError(null);
    try {
      await mutations.setPotential(cycleId, person.employeeId, {
        level,
        ...(why?.trim() ? { reason: why.trim() } : {}),
      });
      moveOn();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  const placed = queue.length - skipped;
  return (
    <WizardShell
      open
      onClose={onClose}
      name="Talent map"
      step={Math.min(at, queue.length - 1)}
      total={queue.length}
      title={
        person
          ? `How far could ${person.employeeName} go?`
          : "Everyone is on the map"
      }
      error={error}
      busy={busy}
      hideNext={!asking}
      canNext={reason.trim().length >= POTENTIAL_REASON_MIN}
      whyNot={REASON_SHORT}
      nextLabel="Place them"
      onNext={() => void place("HIGH", reason)}
      {...(person
        ? {
            lead: [
              person.jobTitle,
              person.bandLabel ? `${person.bandLabel} this period` : null,
            ]
              .filter(Boolean)
              .join(" · "),
            links: (
              <WizardLink
                onClick={() => {
                  setSkipped(skipped + 1);
                  moveOn();
                }}
              >
                Skip for now
              </WizardLink>
            ),
          }
        : {
            done: (
              <SuccessMoment
                headingLevel={1}
                focusHeading
                art={
                  <ApprovalMark
                    state={skipped === 0 ? "done" : "part"}
                    size={112}
                  />
                }
                title={
                  skipped === 0
                    ? "Everyone is on the map"
                    : placed === 1
                      ? "1 person placed"
                      : `${String(placed)} people placed`
                }
                {...(skipped > 0
                  ? { lead: `${String(skipped)} left for later.` }
                  : {})}
                actions={
                  <Button variant="accent" size="lg" onClick={onClose}>
                    See the map
                  </Button>
                }
              />
            ),
          })}
    >
      <div className="flex flex-col gap-3">
        {POTENTIAL_CHOICES.map((choice) => (
          <BigChoice
            key={choice.level}
            selected={asking && choice.level === "HIGH"}
            onClick={() =>
              choice.level === "HIGH"
                ? setAsking(true)
                : void place(choice.level)
            }
          >
            {choice.label}
          </BigChoice>
        ))}
      </div>
      {asking && <Reason value={reason} onChange={setReason} />}
    </WizardShell>
  );
}

const REASON_SHORT = "Say why, in a sentence.";

/** "Ready for a bigger role" is what a promotion is decided from, so it says why. */
function Reason({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (next: string) => void;
  error?: string;
}) {
  return (
    <Field label="Why" {...(error ? { error } : {})}>
      <Textarea
        rows={3}
        value={value}
        autoFocus
        onChange={(event) => onChange(event.target.value)}
        placeholder="What you have seen that puts them here."
      />
    </Field>
  );
}

/** Move one person on the map, or take them off it. */
function PlaceDialog({
  cycleId,
  person,
  onClose,
  onDone,
}: {
  cycleId: string;
  person: ApiNineBoxPerson;
  onClose: () => void;
  onDone: () => void;
}) {
  const mutations = useCycleMutations();
  const [level, setLevel] = useState<ApiPotentialLevel>(
    person.potential ?? "MEDIUM",
  );
  const [reason, setReason] = useState(person.potentialReason ?? "");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const needsReason =
    level === "HIGH" && reason.trim().length < POTENTIAL_REASON_MIN;

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setFailure(null);
    try {
      await work();
      onDone();
    } catch (error) {
      setFailure(
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`How far could ${person.employeeName} go?`}
      footer={
        <>
          {person.potential && (
            <Button
              variant="ghost"
              className="mr-auto"
              disabled={busy}
              onClick={() =>
                void run(() =>
                  mutations.clearPotential(cycleId, person.employeeId),
                )
              }
            >
              Take off the map
            </Button>
          )}
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            onClick={() => {
              setTried(true);
              if (needsReason) return;
              void run(() =>
                mutations.setPotential(cycleId, person.employeeId, {
                  level,
                  ...(reason.trim() ? { reason: reason.trim() } : {}),
                }),
              );
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {POTENTIAL_CHOICES.map((choice) => (
          <BigChoice
            key={choice.level}
            selected={level === choice.level}
            onClick={() => setLevel(choice.level)}
          >
            {choice.label}
          </BigChoice>
        ))}
        {level === "HIGH" && (
          <Reason
            value={reason}
            onChange={setReason}
            {...(tried && needsReason ? { error: REASON_SHORT } : {})}
          />
        )}
        {failure && (
          <p role="alert" className="text-body-sm text-ink">
            {failure}
          </p>
        )}
      </div>
    </Modal>
  );
}
