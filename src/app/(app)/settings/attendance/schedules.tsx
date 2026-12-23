"use client";

import { useState } from "react";
import {
  Button,
  ConfirmDialog,
  Field,
  FieldRow,
  FieldSet,
  Input,
  LEDGER_TABLE,
  LoadState,
  Modal,
  Switch,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { useOpened } from "@/components/payroll/use-opened";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import type { ApiWorkSchedule, WorkScheduleBody } from "@/lib/api/attendance";
import { useDepartments } from "@/lib/store/departments";
import { useWorkSchedules } from "@/lib/store/work-schedules";
import {
  endsNextMorning,
  PRECEDENCE,
  scheduleAudience,
  summariseDays,
  WEEKDAYS,
  windowProblem,
} from "@/lib/work-schedules";
import { RowMenu } from "../../people/attendance/page-menu";
import {
  DepartmentChecklist,
  PeopleChecklist,
  usePeopleOptions,
} from "./audience-picker";

/**
 * Schedules: a named week, and who works it.
 *
 * Whose hours apply on a given day is the server's to decide, in one order: a
 * person's own schedule, then their department's, then the company's hours, with
 * a special day above all of them. Nothing here works that out, and the one line
 * that says it is behind the info icon.
 *
 * The editor takes a new `key` each time it opens, or it would show every
 * schedule as whichever one was edited first.
 */

/** The company's own day, which a newly switched-on day starts from. */
export type CompanyHours = {
  start: string;
  end: string;
  /** ISO weekdays the company works, so a new schedule starts as the usual week. */
  weekdays: readonly number[];
};

type DayDraft = { iso: number; on: boolean; start: string; end: string };

function initialDays(
  schedule: ApiWorkSchedule | null,
  hours: CompanyHours,
): DayDraft[] {
  return WEEKDAYS.map(({ iso }) => {
    const found = schedule?.days.find((day) => day.weekday === iso);
    if (found) return { iso, on: true, start: found.start, end: found.end };
    return {
      iso,
      /* A new schedule starts as the company's usual week, so Saturday is one
         switch away. An existing one is exactly what it was saved as. */
      on: schedule === null && hours.weekdays.includes(iso),
      start: hours.start,
      end: hours.end,
    };
  });
}

const NO_PEOPLE: ApiWorkSchedule["people"] = [];

export function SchedulesPanel({
  hours,
  adding,
}: {
  hours: CompanyHours;
  /** Opened by the button in the page's header. */
  adding: { open: boolean; key: string; close: () => void };
}) {
  const state = useWorkSchedules();
  const editing = useOpened<ApiWorkSchedule>();
  const deleting = useOpened<ApiWorkSchedule>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const confirmDelete = async () => {
    if (!deleting.about) return;
    setBusy(true);
    setRefused(null);
    try {
      await state.remove(deleting.about.id);
      deleting.close();
    } catch (caught) {
      setRefused(reasonOf(caught, "That did not delete. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <LoadState
        loading={state.loading}
        error={state.error}
        subject="the schedules"
        onRetry={state.reload}
        hasData={state.schedules.length > 0}
        skeleton="table"
      >
        {state.schedules.length === 0 ? (
          <p className="text-body-sm text-muted">
            No schedules. Everybody works the company hours.
          </p>
        ) : (
          <TableWrap caption="Schedules" className={LEDGER_TABLE}>
            <THead>
              <TH>Schedule</TH>
              <TH className="max-md:hidden">Hours</TH>
              <TH className="max-sm:hidden">
                <span className="inline-flex items-center gap-1.5">
                  Who works it
                  <InfoTooltip text={PRECEDENCE} label="Whose hours apply" />
                </span>
              </TH>
              {state.editable && (
                <TH>
                  <span className="sr-only">More</span>
                </TH>
              )}
            </THead>
            <TBody>
              {state.schedules.map((schedule) => (
                <TR
                  key={schedule.id}
                  {...(state.editable
                    ? {
                        interactive: true,
                        onClick: rowClick(() => editing.show(schedule)),
                      }
                    : {})}
                >
                  <TDPrimary
                    title={
                      state.editable ? (
                        <button
                          type="button"
                          aria-label={`Edit ${schedule.name}`}
                          onClick={() => editing.show(schedule)}
                        >
                          {schedule.name}
                        </button>
                      ) : (
                        schedule.name
                      )
                    }
                    subtitle={
                      <span className="tabular md:hidden">
                        {summariseDays(schedule.days)}
                      </span>
                    }
                  />
                  <TD className="tabular max-md:hidden">
                    {summariseDays(schedule.days)}
                  </TD>
                  <TD className="max-sm:hidden">
                    {scheduleAudience(schedule)}
                  </TD>
                  {state.editable && (
                    <TD align="right" className="w-12">
                      <RowMenu
                        label={`More for ${schedule.name}`}
                        items={[
                          {
                            label: "Delete",
                            tone: "danger",
                            onSelect: () => {
                              setRefused(null);
                              deleting.show(schedule);
                            },
                          },
                        ]}
                      />
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
          </TableWrap>
        )}
      </LoadState>

      <ScheduleEditor
        key={adding.key}
        open={adding.open}
        schedule={null}
        hours={hours}
        onClose={adding.close}
        onSave={async (body) => {
          await state.create(body);
          adding.close();
        }}
      />
      {editing.about && (
        <ScheduleEditor
          key={editing.key}
          open={editing.open}
          schedule={editing.about}
          hours={hours}
          onClose={editing.close}
          onSave={async (body) => {
            if (editing.about) await state.update(editing.about.id, body);
            editing.close();
          }}
        />
      )}

      <ConfirmDialog
        open={deleting.open}
        onClose={deleting.close}
        loading={busy}
        notice={refused}
        title={`Delete ${deleting.about?.name ?? "this schedule"}?`}
        confirmLabel="Delete"
        body="Everybody on it goes back to the company hours."
        onConfirm={() => void confirmDelete()}
      />
    </>
  );
}

/* -------------------------------------------------------------------------- */

export function ScheduleEditor({
  open,
  schedule,
  hours,
  onClose,
  onSave,
}: {
  open: boolean;
  /** Null when adding. */
  schedule: ApiWorkSchedule | null;
  hours: CompanyHours;
  onClose: () => void;
  /** Rejects with the reason it was refused, and the dialog stays open. */
  onSave: (body: WorkScheduleBody) => Promise<void>;
}) {
  const [name, setName] = useState(schedule?.name ?? "");
  const [days, setDays] = useState(() => initialDays(schedule, hours));
  const [departmentIds, setDepartmentIds] = useState<string[]>(
    () => schedule?.departments.map((department) => department.id) ?? [],
  );
  const [employeeIds, setEmployeeIds] = useState<string[]>(
    () => schedule?.people.map((person) => person.id) ?? [],
  );
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const departments = useDepartments().flat;
  const { people, loading } = usePeopleOptions(schedule?.people ?? NO_PEOPLE);

  const setDay = (iso: number, change: Partial<DayDraft>) =>
    setDays((current) =>
      current.map((day) => (day.iso === iso ? { ...day, ...change } : day)),
    );

  const working = days.filter((day) => day.on);
  const nameMissing = name.trim() === "";
  const noDays = working.length === 0;
  /* An end earlier than the start is a night shift, not a mistake. What is left
     to refuse is a window with no length, one that is not a time, and one that
     runs past a plausible shift: the API's own sentences, on the field. */
  const problemWith = (day: DayDraft) =>
    day.on ? windowProblem(day.start, day.end) : null;
  const valid =
    !nameMissing && !noDays && !days.some((day) => problemWith(day) !== null);

  const save = async () => {
    setAttempted(true);
    if (!valid) return;
    setBusy(true);
    setRefused(null);
    try {
      await onSave({
        name: name.trim(),
        days: working.map((day) => ({
          weekday: day.iso,
          start: day.start,
          end: day.end,
        })),
        departmentIds,
        employeeIds,
      });
    } catch (caught) {
      setRefused(reasonOf(caught));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={schedule ? schedule.name : "Add schedule"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" loading={busy} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <Field
          label="Name"
          error={attempted && nameMissing ? "Give it a name" : undefined}
        >
          <Input
            value={name}
            placeholder="Production"
            autoFocus={schedule === null}
            onChange={(event) => {
              const next = event.target.value;
              setName(next);
            }}
          />
        </Field>

        <FieldSet legend="Days">
          <ul className="divide-y divide-line">
            {WEEKDAYS.map(({ iso, long }) => {
              const day = days.find((one) => one.iso === iso);
              if (!day) return null;
              const problem = problemWith(day);
              const bad = problem !== null;
              return (
                <li
                  key={iso}
                  className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <Switch
                    className="sm:w-40"
                    label={long}
                    checked={day.on}
                    onChange={(event) => {
                      const on = event.target.checked;
                      setDay(iso, { on });
                    }}
                  />
                  {day.on && (
                    <div className="flex flex-col gap-1 sm:w-80">
                      <FieldRow cols={2} phone="pair">
                        <Input
                          type="time"
                          aria-label={`${long} starts`}
                          aria-invalid={bad || undefined}
                          value={day.start}
                          onChange={(event) => {
                            const start = event.target.value;
                            setDay(iso, { start });
                          }}
                        />
                        <Input
                          type="time"
                          aria-label={`${long} ends`}
                          aria-invalid={bad || undefined}
                          value={day.end}
                          onChange={(event) => {
                            const end = event.target.value;
                            setDay(iso, { end });
                          }}
                        />
                      </FieldRow>
                      {problem ? (
                        <p className="text-body-sm text-danger-text">
                          {problem}
                        </p>
                      ) : endsNextMorning(day.start, day.end) ? (
                        <p className="text-meta text-muted">
                          Ends the next morning
                        </p>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {attempted && noDays && (
            <p className="text-body-sm text-danger-text">
              Switch on at least one day
            </p>
          )}
        </FieldSet>

        {(departments.length > 0 || people.length > 0) && (
          <div className="flex flex-col gap-4">
            <p className="text-body-sm font-medium text-ink">Applies to</p>
            {departments.length > 0 && (
              <FieldSet legend="Departments">
                <DepartmentChecklist
                  departments={departments}
                  value={departmentIds}
                  onChange={setDepartmentIds}
                />
              </FieldSet>
            )}
            {(people.length > 0 || loading) && (
              <FieldSet legend="People">
                {loading ? (
                  <p className="text-body-sm text-muted">Loading</p>
                ) : (
                  <PeopleChecklist
                    people={people}
                    value={employeeIds}
                    onChange={setEmployeeIds}
                  />
                )}
              </FieldSet>
            )}
          </div>
        )}
        <Refusal>{refused}</Refusal>
      </div>
    </Modal>
  );
}
