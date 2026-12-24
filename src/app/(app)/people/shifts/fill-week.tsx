"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/cn";
import { useDebounced } from "@/lib/use-debounced";
import {
  Button,
  Checkbox,
  Field,
  FieldRow,
  Input,
  Modal,
  SegmentedControl,
  Select,
  Skeleton,
  StepperModal,
  useStepper,
  type Step,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  addDays,
  crossesMidnight,
  dayAbbrev,
  dayOfMonth,
  daysBetween,
  shortDay,
  type ApiPattern,
  type ApiShift,
} from "@/lib/api/shifts";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { previewPattern, useRota, useShiftMutations } from "@/lib/store/shifts";
import { colourFor, shiftColours, type ShiftColour } from "./palette";
import { lastPaidDay, paidLine, planWeek, type Week } from "./rota-edits";

/** The API's own ceiling, said once here so the picker can enforce it. */
const MAX_PEOPLE = 100;
/** A quarter. Longer than this and the API refuses the generation. */
const MAX_DAYS = 92;

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

const LENGTHS = [
  { days: 7, label: "1 week" },
  { days: 14, label: "2 weeks" },
  { days: 28, label: "4 weeks" },
  { days: 91, label: "3 months" },
] as const;

type Starter = {
  name: string;
  shortName: string;
  startTime: string;
  endTime: string;
  breakMinutes: string;
  on: boolean;
};

/** What most places that run shifts run. Every time can be changed. */
const STARTERS: Starter[] = [
  {
    name: "Day",
    shortName: "D",
    startTime: "08:00",
    endTime: "17:00",
    breakMinutes: "60",
    on: false,
  },
  {
    name: "Morning",
    shortName: "M",
    startTime: "06:00",
    endTime: "14:00",
    breakMinutes: "30",
    on: false,
  },
  {
    name: "Afternoon",
    shortName: "A",
    startTime: "14:00",
    endTime: "22:00",
    breakMinutes: "30",
    on: false,
  },
  {
    name: "Night",
    shortName: "N",
    startTime: "22:00",
    endTime: "06:00",
    breakMinutes: "30",
    on: false,
  },
];

const said = (caught: unknown): string =>
  caught instanceof ApiError
    ? caught.message
    : "That did not go through. Try again.";

/**
 * Putting people on the rota: who, then their week.
 *
 * A company with no shifts yet starts one step earlier, by ticking the ones it
 * runs, so the first shift and the first rota are one sitting and not two
 * screens.
 *
 * ## A week, not a rule
 *
 * The week is filled in by pressing squares, the way it would be drawn on paper,
 * and then repeated. A company on a rotation picks one of its cycles instead and
 * sees the first fortnight it makes, because "four on, four off from the 24th"
 * is a sentence two people can read differently.
 *
 * ## Overwriting is not offered
 *
 * A day somebody already has a shift on is left as it is, and the dialog says so
 * before anything is written. A cycle written again over its own days replaces
 * them; anything else in its way is refused by the API, by name.
 */
export function FillWeek({
  open,
  onClose,
  patterns,
  shifts,
  defaultFrom,
  paidTo,
  person,
  canCreateShifts,
  canFill,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  patterns: ApiPattern[];
  shifts: ApiShift[];
  /** The first day of the week the grid is showing, or today if that is later. */
  defaultFrom: string;
  /** The last day the grid shows that is already paid, and so cannot change. */
  paidTo: string | null;
  /** Filling one person's week from their row: nobody to choose. */
  person: { id: string; name: string } | null;
  /** `MANAGE_SHIFTS`: may define the shifts a new rota needs. */
  canCreateShifts: boolean;
  /** `MANAGE_ROTA`: may put somebody on a day. */
  canFill: boolean;
  /** The first day written, so the grid can show it. */
  onDone: (from: string | null) => void;
}) {
  const { bulkAssign, createShift } = useShiftMutations();
  const usable = shifts.filter((shift) => shift.active && !shift.archived);
  const cycles = patterns.filter(
    (pattern) =>
      pattern.active && !pattern.archived && pattern.shiftDaysPerCycle > 0,
  );

  /* Decided once, when the dialog opens: making the shifts is what empties the
     reason for the step, and it must not vanish from under the person on it. */
  const [steps] = useState<Step[]>(() => [
    ...(usable.length === 0 && canCreateShifts
      ? [{ id: "shifts", label: "Your shifts" }]
      : []),
    ...(canFill && !person ? [{ id: "people", label: "Who" }] : []),
    ...(canFill ? [{ id: "week", label: "Their week" }] : []),
  ]);
  const stepper = useStepper(steps);
  const step = steps[stepper.index]?.id;

  const [starters, setStarters] = useState(STARTERS);
  const [chosen, setChosen] = useState<string[]>(person ? [person.id] : []);
  const [names, setNames] = useState<Record<string, string>>(
    person ? { [person.id]: person.name } : {},
  );
  const [kind, setKind] = useState<"week" | "cycle">("week");
  const [picked, setPicked] = useState<Week | null>(null);
  const [cycleId, setCycleId] = useState(cycles[0]?.id ?? "");
  const [from, setFrom] = useState(defaultFrom);
  const [length, setLength] = useState("28");
  const [until, setUntil] = useState(addDays(defaultFrom, 27));
  const [cycleStart, setCycleStart] = useState("");
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const colours = useMemo(() => shiftColours(shifts), [shifts]);

  /* Weekdays on the first shift until somebody presses a square. */
  const first = usable[0]?.id ?? null;
  const week: Week =
    picked ?? DAYS.map((_, index) => (index < 5 ? first : null));

  const to = length === "date" ? until : addDays(from, Number(length) - 1);
  const span = daysBetween(from, to) + 1;
  const rangeProblem =
    !from || !to
      ? "Choose a day."
      : span < 1
        ? "The last day is before the first."
        : span > MAX_DAYS
          ? "Three months at a time."
          : null;
  const cycleProblem =
    kind === "cycle" && cycleStart && cycleStart > from
      ? "On or before the first day."
      : null;

  /* What these people already have in the range, so nothing is written over and
     nothing has to be refused for it. */
  const existing = useRota({
    from,
    to: rangeProblem ? from : to,
    includeUnrostered: false,
  });
  const paidIn = lastPaidDay(existing.rota);
  const paidProblem = paidIn ? paidLine(paidIn) : null;
  const dateProblem = rangeProblem ?? paidProblem;
  const taken = useMemo(
    () =>
      new Map(
        (existing.rota?.rows ?? []).map((row) => [
          row.employeeId,
          new Set(row.days.flatMap((cell) => (cell ? [cell.date] : []))),
        ]),
      ),
    [existing.rota],
  );
  const plan = planWeek({
    employeeIds: chosen,
    week,
    from,
    to: dateProblem ? from : to,
    taken,
  });
  const cycle = cycles.find((row) => row.id === cycleId) ?? null;

  const ticked = starters.filter((row) => row.on);
  const canContinue =
    step === "shifts"
      ? ticked.length > 0 &&
        ticked.every((row) => row.startTime !== "" && row.endTime !== "")
      : step === "people"
        ? chosen.length > 0 && chosen.length <= MAX_PEOPLE
        : dateProblem === null &&
          cycleProblem === null &&
          (kind === "cycle" ? cycle !== null : plan.blocks.length > 0);

  /** Makes the ticked shifts. False when one was refused, with the reason up. */
  const makeShifts = async (): Promise<boolean> => {
    setBusy(true);
    setRefused(null);
    try {
      for (const row of ticked) {
        await createShift({
          name: row.name,
          shortName: row.shortName,
          startTime: row.startTime,
          endTime: row.endTime,
          unpaidBreakMinutes: Number(row.breakMinutes) || 0,
        });
        /* Off the list as it is made, so a second press does not make it twice. */
        setStarters((all) =>
          all.map((entry) =>
            entry.name === row.name ? { ...entry, on: false } : entry,
          ),
        );
      }
      onDone(null);
      return true;
    } catch (caught) {
      setRefused(said(caught));
      onDone(null);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    if (step === "shifts") {
      if (await makeShifts()) onClose();
      return;
    }
    setBusy(true);
    setRefused(null);
    let written = 0;
    try {
      if (kind === "cycle") {
        await bulkAssign({
          employeeIds: chosen,
          patternId: cycleId,
          from,
          to,
          ...(cycleStart ? { cycleStart } : {}),
        });
      } else {
        for (const block of plan.blocks) {
          await bulkAssign(block);
          written += 1;
        }
      }
      onDone(from);
      onClose();
    } catch (caught) {
      setRefused(
        written > 0
          ? `${said(caught)} The days before that are on the rota.`
          : said(caught),
      );
      if (written > 0) {
        existing.reload();
        onDone(from);
      }
    } finally {
      setBusy(false);
    }
  };

  const title = person
    ? `${person.name}'s week`
    : steps[0]?.id === "shifts"
      ? "Set up your shifts"
      : "Put people on the rota";
  const finishLabel =
    step === "shifts"
      ? "Add these shifts"
      : person
        ? "Fill in their week"
        : `Put ${String(chosen.length)} ${chosen.length === 1 ? "person" : "people"} on the rota`;

  /* Picking people or squares is not typing, but it is work all the same, and the
     step it was done on may no longer be on the screen. */
  const unsaved =
    (!person && chosen.length > 0) || picked !== null || ticked.length > 0
      ? true
      : undefined;

  const body = (
    <>
      {paidTo && stepper.index === 0 && (
        <p className="mb-5 text-body-sm text-muted">{paidLine(paidTo)}</p>
      )}
      {step === "shifts" && (
        <StarterShifts
          rows={starters}
          onChange={(name, change) =>
            setStarters((all) =>
              all.map((row) =>
                row.name === name ? { ...row, ...change } : row,
              ),
            )
          }
        />
      )}

      {step === "people" && (
        <ChoosePeople
          chosen={chosen}
          onToggle={(id, name) => {
            setNames((all) => ({ ...all, [id]: name }));
            setChosen((all) =>
              all.includes(id)
                ? all.filter((entry) => entry !== id)
                : [...all, id],
            );
          }}
        />
      )}

      {step === "week" && (
        <div className="flex flex-col gap-6">
          {cycles.length > 0 && (
            <SegmentedControl<"week" | "cycle">
              label="What they work"
              value={kind}
              onChange={setKind}
              options={[
                { value: "week", label: "The same each week" },
                { value: "cycle", label: "A cycle" },
              ]}
            />
          )}

          {kind === "week" ? (
            <WeekSquares
              week={week}
              shifts={usable}
              colours={colours}
              onChange={setPicked}
            />
          ) : (
            <Field label="Cycle">
              <Select
                value={cycleId}
                onChange={(event) => setCycleId(event.target.value)}
              >
                {cycles.map((row) => (
                  <option key={row.id} value={row.id}>
                    {`${row.name}, ${String(row.shiftDaysPerCycle)} on, ${String(row.cycleDays - row.shiftDaysPerCycle)} off`}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          <FieldRow phone="pair">
            <Field
              label="First day"
              required
              {...(paidProblem && !rangeProblem ? { error: paidProblem } : {})}
            >
              <Input
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
            </Field>
            <Field
              label="For"
              {...(rangeProblem && length !== "date"
                ? { error: rangeProblem }
                : {})}
            >
              <Select
                value={length}
                onChange={(event) => {
                  if (event.target.value === "date") setUntil(to);
                  setLength(event.target.value);
                }}
              >
                {LENGTHS.map((row) => (
                  <option key={row.days} value={String(row.days)}>
                    {row.label}
                  </option>
                ))}
                <option value="date">Until a date</option>
              </Select>
            </Field>
          </FieldRow>
          {length === "date" && (
            <Field
              label="Last day"
              required
              {...(rangeProblem ? { error: rangeProblem } : {})}
            >
              <Input
                type="date"
                value={until}
                min={from}
                onChange={(event) => setUntil(event.target.value)}
              />
            </Field>
          )}

          {kind === "cycle" && cycle && !dateProblem && (
            <>
              <CyclePreview
                days={previewPattern(
                  cycle,
                  from,
                  Math.min(14, span),
                  cycleStart || undefined,
                )}
                colours={colours}
              />
              {more ? (
                <Field
                  label="Start the cycle on"
                  help="Set it earlier to put a second crew out of step with the first."
                  {...(cycleProblem ? { error: cycleProblem } : {})}
                >
                  <Input
                    type="date"
                    value={cycleStart}
                    max={from}
                    onChange={(event) => setCycleStart(event.target.value)}
                  />
                </Field>
              ) : (
                <button
                  type="button"
                  onClick={() => setMore(true)}
                  className="min-h-11 cursor-pointer self-start text-body-sm font-medium text-accent-text underline underline-offset-2 sm:min-h-0"
                >
                  More
                </button>
              )}
            </>
          )}

          {kind === "week" && !dateProblem && (
            <p aria-live="polite" className="text-body-sm text-muted">
              {plan.blocks.length === 0 && plan.kept.length > 0
                ? "They already have a shift on every one of these days."
                : `Until ${shortDay(to)}.`}
              {plan.blocks.length > 0 && plan.kept.length > 0 && (
                <>
                  {" "}
                  {plan.kept.length === 1
                    ? `${names[plan.kept[0]?.employeeId ?? ""] ?? "One person"} already has ${String(plan.kept[0]?.days ?? 0)} of these days, and those stay as they are.`
                    : `${String(plan.kept.length)} people already have some of these days, and those stay as they are.`}
                </>
              )}
            </p>
          )}
        </div>
      )}

      {refused && (
        <p role="alert" className="mt-5 text-body-sm text-ink">
          {refused}
        </p>
      )}
    </>
  );

  /* One thing to answer is a form, not step 1 of 1. */
  if (steps.length === 1) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        unsaved={unsaved}
        size="lg"
        title={title}
        footer={
          <>
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="accent"
              onClick={() => void finish()}
              loading={busy}
              disabled={!canContinue}
            >
              {finishLabel}
            </Button>
          </>
        }
      >
        {body}
      </Modal>
    );
  }

  return (
    <StepperModal
      open={open}
      onClose={onClose}
      unsaved={unsaved}
      size="lg"
      title={title}
      stepper={{
        ...stepper,
        next: () => {
          setRefused(null);
          if (step !== "shifts" || ticked.length === 0) stepper.next();
          else
            void makeShifts().then((made) => {
              if (made) stepper.next();
            });
        },
      }}
      onFinish={() => void finish()}
      finishLabel={finishLabel}
      busy={busy}
      canContinue={canContinue}
    >
      {body}
    </StepperModal>
  );
}

/* ------------------------------------------------------------- the shifts */

function StarterShifts({
  rows,
  onChange,
}: {
  rows: readonly Starter[];
  onChange: (name: string, change: Partial<Starter>) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-3 text-body-sm font-medium text-ink">
        Which of these do you run?
      </legend>
      <ul className="divide-y divide-line border-y border-line">
        {rows.map((row) => (
          <li key={row.name} className="py-3">
            <Checkbox
              label={row.name}
              description={`${row.startTime} to ${row.endTime}${crossesMidnight(row.startTime, row.endTime) ? ", next day" : ""}`}
              checked={row.on}
              onChange={() => onChange(row.name, { on: !row.on })}
            />
            {row.on && (
              <FieldRow cols={3} phone="pair" className="mt-3 pl-7">
                <Field label="Starts">
                  <Input
                    type="time"
                    value={row.startTime}
                    onChange={(event) =>
                      onChange(row.name, { startTime: event.target.value })
                    }
                  />
                </Field>
                <Field label="Ends">
                  <Input
                    type="time"
                    value={row.endTime}
                    onChange={(event) =>
                      onChange(row.name, { endTime: event.target.value })
                    }
                  />
                </Field>
                <Field label="Unpaid break, minutes">
                  <Input
                    type="number"
                    min={0}
                    max={480}
                    value={row.breakMinutes}
                    onChange={(event) =>
                      onChange(row.name, { breakMinutes: event.target.value })
                    }
                  />
                </Field>
              </FieldRow>
            )}
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

/* ------------------------------------------------------------- the people */

function ChoosePeople({
  chosen,
  onToggle,
}: {
  chosen: readonly string[];
  onToggle: (id: string, name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const asked = useDebounced(needle, 200);
  /* The list is read in one go and searched here, until the company is larger
     than one read of it: then the search is the API's. */
  const [large, setLarge] = useState(false);
  const { people, total, loading } = useEmployeeDirectory({
    pageSize: 200,
    ...(large && asked ? { q: asked } : {}),
  });
  if (!large && total > people.length) setLarge(true);
  const visible = large
    ? people
    : people.filter((person) =>
        `${person.fullName} ${person.jobTitle}`.toLowerCase().includes(needle),
      );

  return (
    <div>
      <div className="flex items-center gap-4">
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
          />
          <Input
            type="search"
            aria-label="Find somebody by name or job"
            placeholder="Find somebody"
            className="pl-9"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <span
          aria-live="polite"
          className="tabular shrink-0 text-body-sm text-muted"
        >
          {chosen.length > MAX_PEOPLE
            ? `${String(chosen.length)} chosen, ${String(MAX_PEOPLE)} at most`
            : `${String(chosen.length)} chosen`}
        </span>
      </div>
      <ul className="mt-3 max-h-80 divide-y divide-line overflow-y-auto border-y border-line">
        {loading && people.length === 0
          ? [0, 1, 2, 3, 4].map((line) => (
              <li key={line} className="py-3">
                <Skeleton className="h-8 w-full" />
              </li>
            ))
          : visible.map((person) => (
              <li key={person.id} className="py-2.5">
                <Checkbox
                  label={person.fullName}
                  {...(person.jobTitle ? { description: person.jobTitle } : {})}
                  checked={chosen.includes(person.id)}
                  onChange={() => onToggle(person.id, person.fullName)}
                />
              </li>
            ))}
        {!loading && visible.length === 0 && (
          <li className="py-4 text-body-sm text-muted">Nobody by that name.</li>
        )}
      </ul>
    </div>
  );
}

/* --------------------------------------------------------------- the week */

/**
 * A week to press squares in: a row per shift, a column per day.
 *
 * Each day is a group of radio buttons, so the arrow keys move a day up and down
 * its shifts. A shift's own name fills Monday to Friday with it.
 */
function WeekSquares({
  week,
  shifts,
  colours,
  onChange,
}: {
  week: Week;
  shifts: readonly ApiShift[];
  colours: Map<string, ShiftColour>;
  onChange: (week: Week) => void;
}) {
  const rows: { id: string | null; name: string; short: string }[] = [
    ...shifts.map((shift) => ({
      id: shift.id,
      name: shift.name,
      short: shift.shortName,
    })),
    { id: null, name: "Off", short: "Off" },
  ];
  return (
    <div
      role="group"
      aria-label="Their week"
      className="grid sm:grid-cols-[8rem_repeat(7,minmax(0,1fr))] grid-cols-[5rem_repeat(7,minmax(0,1fr))] items-center gap-1"
    >
      <span />
      {DAYS.map((day) => (
        <span key={day} className="text-center text-meta text-muted">
          <abbr title={day} className="no-underline">
            <span className="sm:hidden">{day.slice(0, 1)}</span>
            <span className="max-sm:hidden">{day.slice(0, 3)}</span>
          </abbr>
        </span>
      ))}
      {rows.map((row) => (
        <WeekRow
          key={row.id ?? "off"}
          row={row}
          week={week}
          colours={colours}
          onChange={onChange}
        />
      ))}
    </div>
  );
}

function WeekRow({
  row,
  week,
  colours,
  onChange,
}: {
  row: { id: string | null; name: string; short: string };
  week: Week;
  colours: Map<string, ShiftColour>;
  onChange: (week: Week) => void;
}) {
  return (
    <>
      <button
        type="button"
        title={`${row.name}, Monday to Friday`}
        onClick={() =>
          onChange(week.map((now, index) => (index < 5 ? row.id : now)))
        }
        className="min-h-10 cursor-pointer truncate rounded-md text-left text-body-sm text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {row.name}
        <span className="sr-only">, Monday to Friday</span>
      </button>
      {DAYS.map((day, index) => {
        const on = (week[index] ?? null) === row.id;
        return (
          <label key={day} className="block cursor-pointer">
            <input
              type="radio"
              name={`week-${day}`}
              aria-label={`${day}: ${row.name}`}
              checked={on}
              onChange={() =>
                onChange(week.map((now, at) => (at === index ? row.id : now)))
              }
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className={cn(
                "flex h-10 items-center justify-center rounded-md border text-meta font-medium transition-colors",
                "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-accent",
                on
                  ? row.id
                    ? colourFor(colours, row.id).block
                    : "border-line-strong bg-surface text-muted"
                  : "border-transparent bg-canvas hover:border-line-strong",
              )}
            >
              {on ? row.short : ""}
            </span>
          </label>
        );
      })}
    </>
  );
}

/** The first fortnight, exactly as the generation will write it. */
function CyclePreview({
  days,
  colours,
}: {
  days: ReturnType<typeof previewPattern>;
  colours: Map<string, ShiftColour>;
}) {
  return (
    <ul aria-label="The first two weeks" className="grid grid-cols-7 gap-1">
      {days.map((day) => (
        <li key={day.date} className="text-center">
          <span className="block text-meta text-muted">
            {`${dayAbbrev(day.date)} ${String(dayOfMonth(day.date))}`}
          </span>
          <span
            className={cn(
              "mt-1 flex h-9 items-center justify-center rounded-md border text-meta font-medium",
              day.shiftId
                ? colourFor(colours, day.shiftId).block
                : "border-transparent bg-canvas text-faint",
            )}
          >
            {day.shiftId ? day.shortName : "Off"}
          </span>
        </li>
      ))}
    </ul>
  );
}
