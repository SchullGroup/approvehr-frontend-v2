"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import {
  Button,
  EmptyState,
  Field,
  Input,
  Modal,
  rowClick,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { useProject } from "@/components/projects/project-context";
import { percent } from "@/lib/projects/progress";
import { sprintDatesProblem } from "@/lib/projects/sprints";
import {
  earliestRunningLeft,
  openingScroll,
  roadmapModel,
  type RoadmapRow,
} from "@/lib/projects/roadmap";
import {
  EMPTY,
  INITIATIVE,
  NEW_INITIATIVE,
  TAB_LABEL,
} from "@/lib/projects/terms";
import type { Issue } from "@/lib/projects/types";

/**
 * Timeline: the project's initiatives, from their start to their due date.
 *
 * Each one with both dates is a bar, filled as far as its tasks are done
 * (weighted by effort, a task with none counting as one, subtasks left out).
 * The month header, the line for today and the whole-pixel positions all come
 * from `lib/projects/roadmap.ts`. One missing a date is listed under it, with
 * the two dates one press away.
 *
 * The timeline scrolls inside its own box, so the page never scrolls sideways,
 * and the names stay put on the left while it does. It opens with today in
 * view. Click anywhere on a row, or focus its bar and press Enter, to open it;
 * the bar is the one tab stop a row has, and the name column is a mouse
 * convenience that says the same thing.
 */

const ROW = "h-16";
const HEAD = "h-14";
const LABEL_COLUMN = "w-36 sm:w-64";
/** The right edge of that column, which is where the timeline comes into view. */
const LABEL_EDGE = "left-36 sm:left-64";
const LABEL_CHAR_PX = 9;

export function RoadmapView() {
  const { project, issues, epics, canWork, today, openIssue, openCreate } =
    useProject();

  const model = useMemo(
    () => roadmapModel({ epics, issues, statuses: project.statuses, today }),
    [epics, issues, project.statuses, today],
  );

  /* Open with today in view, once. Editing an epic's dates must not drag the
     view back to today while somebody is looking at something further along. */
  const scroller = useRef<HTMLDivElement>(null);
  const positioned = useRef(false);
  const drawn = model.rows.length > 0;
  useEffect(() => {
    const el = scroller.current;
    if (!el || !drawn || positioned.current) return;
    const names = el.firstElementChild?.firstElementChild as HTMLElement | null;
    el.scrollLeft = openingScroll({
      todayX: model.todayX,
      earliestLeft: earliestRunningLeft(model.rows, model.todayX),
      viewWidth: el.clientWidth - (names?.offsetWidth ?? 0),
    });
    positioned.current = true;
  }, [drawn, model.todayX, model.rows]);

  const newEpic = () => openCreate({ type: "EPIC" });

  if (epics.length === 0) {
    return (
      <EmptyState
        title={EMPTY.noInitiatives}
        description={`An ${INITIATIVE.one} is a piece of work with several tasks in it.`}
        {...(canWork
          ? {
              action: (
                <Button variant="outline" onClick={newEpic}>
                  <Plus aria-hidden="true" className="size-4" />
                  {NEW_INITIATIVE}
                </Button>
              ),
            }
          : {})}
      />
    );
  }

  const { range } = model;

  const add = canWork && (
    <Button variant="outline" size="sm" onClick={newEpic}>
      <Plus aria-hidden="true" className="size-4" />
      {NEW_INITIATIVE}
    </Button>
  );

  return (
    <div className="space-y-9">
      <h2 className="sr-only">{TAB_LABEL.roadmap}</h2>
      {drawn && (
        <LedgerSection title={INITIATIVE.Many} action={add}>
          <div ref={scroller} className="scroll-x border-y border-line">
            <div className="flex min-w-max">
              {/* Names. Sticky so they stay while the timeline scrolls under
                  them; opaque so what scrolls under them is not visible. */}
              <div
                aria-hidden="true"
                className={`sticky left-0 z-20 shrink-0 border-r border-line bg-surface ${LABEL_COLUMN}`}
              >
                <div className={`border-b border-line ${HEAD}`} />
                {model.rows.map((row) => (
                  <div
                    key={row.epic.id}
                    onClick={rowClick<HTMLDivElement>(() =>
                      openIssue(row.epic),
                    )}
                    className={`flex cursor-pointer flex-col justify-center border-b border-line pr-3 last:border-b-0 hover:bg-canvas ${ROW}`}
                  >
                    <span
                      title={row.epic.title}
                      className="truncate text-body-sm font-medium text-ink"
                    >
                      {row.epic.title}
                    </span>
                    <span className="tabular truncate text-meta text-muted">
                      {row.summary}
                    </span>
                  </div>
                ))}
              </div>

              <div className="relative shrink-0" style={{ width: range.width }}>
                <div className={`relative border-b border-line ${HEAD}`}>
                  {range.months.map((month) => (
                    <span
                      key={month.day}
                      className="absolute top-2 flex whitespace-nowrap text-meta text-muted"
                      style={{ left: month.x, width: month.width }}
                    >
                      {/* Stays readable while its month is part-scrolled. */}
                      <span className={`sticky pl-2 ${LABEL_EDGE}`}>
                        {month.label}
                      </span>
                    </span>
                  ))}
                </div>

                {/* Month lines and the line for today, behind the bars. */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                >
                  {range.months.map((month, index) =>
                    index === 0 ? null : (
                      <span
                        key={month.day}
                        className="absolute inset-y-0 border-l border-line"
                        style={{ left: month.x }}
                      />
                    ),
                  )}
                  <span
                    className="absolute bottom-0 top-8 flex -translate-x-1/2 flex-col items-center"
                    style={{ left: model.todayX }}
                  >
                    <span className="bg-surface px-1 text-meta font-semibold text-accent-text">
                      Today
                    </span>
                    <span className="w-px flex-1 bg-accent-text" />
                  </span>
                </div>

                <ul aria-label={`${INITIATIVE.Many} on the timeline`}>
                  {model.rows.map((row) => (
                    <li
                      key={row.epic.id}
                      onClick={rowClick<HTMLLIElement>(() =>
                        openIssue(row.epic),
                      )}
                      className={`relative cursor-pointer border-b border-line last:border-b-0 ${ROW}`}
                    >
                      <Bar row={row} onOpen={() => openIssue(row.epic)} />
                      {!row.labelInside && row.label && (
                        <OutsideLabel row={row} width={range.width} />
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </LedgerSection>
      )}

      {model.undated.length > 0 && (
        <Undated
          epics={model.undated}
          onOpen={openIssue}
          action={drawn ? null : add}
        />
      )}
    </div>
  );
}

/**
 * One epic's bar: a track, a fill to the epic's progress, and its label.
 *
 * The label is written twice and clipped — ink over the unfilled part, light over
 * the fill — so it keeps its contrast on both halves in both themes. Only the
 * ink copy is exposed to a screen reader; the button's own name carries the
 * dates and the count.
 */
function Bar({ row, onOpen }: { row: RoadmapRow; onOpen: () => void }) {
  const fill = row.progress.ratio === null ? 0 : percent(row.progress.ratio);
  const label = (className: string, clip?: string) => (
    <span
      aria-hidden="true"
      className={`absolute inset-0 flex items-center overflow-hidden whitespace-nowrap px-2 text-meta font-semibold ${className}`}
      {...(clip ? { style: { clipPath: clip } } : {})}
    >
      {row.label}
    </span>
  );
  return (
    <button
      type="button"
      onClick={onOpen}
      title={row.description}
      aria-label={row.description}
      className="absolute top-1/2 z-10 block h-8 -translate-y-1/2 overflow-hidden rounded-md border border-accent-line bg-accent-soft text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
      style={{ left: row.left, width: row.width }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 bg-cat-1"
        style={{ width: `${fill}%` }}
      />
      {row.labelInside && (
        <>
          {label("text-ink")}
          {fill > 0 && label("text-canvas", `inset(0 ${100 - fill}% 0 0)`)}
        </>
      )}
    </button>
  );
}

/**
 * The label of a bar too short to hold it, written beside it: to the right, or to
 * the left when the right would run past the end of the timeline.
 */
function OutsideLabel({ row, width }: { row: RoadmapRow; width: number }) {
  const room = width - (row.left + row.width);
  const needs = row.label.length * LABEL_CHAR_PX + 16;
  const onLeft = room < needs;
  return (
    <span
      aria-hidden="true"
      className="tabular absolute top-1/2 -translate-y-1/2 whitespace-nowrap px-2 text-meta font-semibold text-ink"
      style={
        onLeft ? { right: width - row.left } : { left: row.left + row.width }
      }
    >
      {row.label}
    </span>
  );
}

/** The initiatives that cannot be drawn yet, each one press from being drawn. */
function Undated({
  epics,
  onOpen,
  action,
}: {
  epics: Issue[];
  onOpen: (epic: Issue) => void;
  action: React.ReactNode;
}) {
  const { canWork } = useProject();
  const [asking, setAsking] = useState<Issue | null>(null);
  const [open, setOpen] = useState(false);
  const name = `${INITIATIVE.Many} without dates`;
  return (
    <section aria-label={name}>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
        <h2 className="text-body-md font-semibold text-ink">{name}</h2>
        {action}
      </div>
      <ul className="mt-2 border-t border-line">
        {epics.map((epic) => (
          <li
            key={epic.id}
            className="flex min-h-13 items-center justify-between gap-3 border-b border-line py-2"
          >
            <button
              type="button"
              onClick={() => onOpen(epic)}
              className="min-w-0 truncate rounded-sm text-left text-body-sm font-medium text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
            >
              <span className="sr-only">{epic.key}: </span>
              {epic.title}
            </button>
            {canWork && (
              <Button
                size="sm"
                variant="outline"
                aria-label={`Set dates for ${epic.title}`}
                onClick={() => {
                  setAsking(epic);
                  setOpen(true);
                }}
              >
                Set dates
              </Button>
            )}
          </li>
        ))}
      </ul>
      <DatesDialog epic={asking} open={open} onClose={() => setOpen(false)} />
    </section>
  );
}

/** The two dates and nothing else: saving them puts the initiative on the timeline. */
function DatesDialog({
  epic,
  open,
  onClose,
}: {
  epic: Issue | null;
  open: boolean;
  onClose: () => void;
}) {
  const { actions } = useProject();
  const formId = useId();
  const [start, setStart] = useState("");
  const [due, setDue] = useState("");
  const [startError, setStartError] = useState("");
  const [dueError, setDueError] = useState("");
  const [refusal, setRefusal] = useState("");
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setStart(epic?.startDate ?? "");
      setDue(epic?.dueDate ?? "");
      setStartError("");
      setDueError("");
      setRefusal("");
      setBusy(false);
    }
  }
  if (!epic) return null;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!epic) return;
    const early = sprintDatesProblem(start || null, due || null);
    setStartError(start ? "" : "Choose the day it starts.");
    setDueError(due ? (early ?? "") : "Choose the day it is due.");
    if (!start || !due || early) return;
    setBusy(true);
    setRefusal("");
    const result = await actions.patchIssue(
      epic,
      { startDate: start, dueDate: due },
      { quiet: true },
    );
    if (!result.ok) {
      setBusy(false);
      setRefusal(result.message);
      return;
    }
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={epic.title}
      size="sm"
      footer={
        <>
          {refusal && (
            <p role="alert" className="mr-auto text-body-sm text-ink">
              {refusal}
            </p>
          )}
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="accent" loading={busy}>
            Save dates
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => void save(event)}
        className="grid gap-4 sm:grid-cols-2"
      >
        <Field
          label="Start date"
          {...(startError ? { error: startError } : {})}
        >
          <Input
            type="date"
            value={start}
            onChange={(event) => setStart(event.target.value)}
          />
        </Field>
        <Field label="Due date" {...(dueError ? { error: dueError } : {})}>
          <Input
            type="date"
            value={due}
            onChange={(event) => setDue(event.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}
