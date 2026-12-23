"use client";

import { useMemo, useState } from "react";
import {
  Button,
  ConfirmDialog,
  Field,
  FieldRow,
  Input,
  LEDGER_TABLE,
  LoadState,
  Modal,
  SegmentedControl,
  Select,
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
import type {
  ApiSpecialDay,
  SpecialDayBody,
  SpecialDayPatch,
  SpecialDayScope,
} from "@/lib/api/attendance";
import { useDepartments } from "@/lib/store/departments";
import { useOrgTimezone } from "@/lib/store/session";
import { useSpecialDays } from "@/lib/store/work-schedules";
import { todayIn } from "@/lib/time";
import {
  dayLabel,
  endsNextMorning,
  orderSpecialDays,
  PRECEDENCE,
  specialDayHours,
  specialDayWho,
  windowProblem,
} from "@/lib/work-schedules";
import { RowMenu } from "../../people/attendance/page-menu";
import { groupByDepartment, usePeopleOptions } from "./audience-picker";
import type { CompanyHours } from "./schedules";

/**
 * Special days: one date that does not follow the usual week.
 *
 * Off, or a custom time range, for everybody, one department or one person. A
 * special day beats every schedule and the company hours, and that is the
 * server's to apply: this only keeps the list.
 *
 * Who a day is for is chosen when it is added, and not changed after.
 * The API's change takes the same fields as an add, and says nothing about how a
 * department's day becomes a person's. Rather than offer a control that might
 * only be refused, an existing day shows who it is for as plain text, and the
 * way to move it is to remove it and add it again.
 */

const NO_PEOPLE: { id: string; name: string; departmentId: string | null }[] =
  [];

const SCOPES: { value: SpecialDayScope; label: string }[] = [
  { value: "COMPANY", label: "Everybody" },
  { value: "DEPARTMENT", label: "A department" },
  { value: "PERSON", label: "A person" },
];

type Kind = "off" | "custom";

const KINDS: { value: Kind; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "custom", label: "Custom hours" },
];

export function SpecialDaysPanel({
  hours,
  adding,
}: {
  hours: CompanyHours;
  /** Opened by the button in the page's header. */
  adding: { open: boolean; key: string; close: () => void };
}) {
  const state = useSpecialDays();
  const timeZone = useOrgTimezone();
  const today = todayIn(timeZone);
  const editing = useOpened<ApiSpecialDay>();
  const deleting = useOpened<ApiSpecialDay>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const ordered = useMemo(
    () => orderSpecialDays(state.days, today),
    [state.days, today],
  );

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
        subject="the special days"
        onRetry={state.reload}
        hasData={ordered.length > 0}
        skeleton="table"
      >
        {ordered.length === 0 ? (
          <p className="text-body-sm text-muted">
            No special days. Every week runs as usual.
          </p>
        ) : (
          <TableWrap caption="Special days" className={LEDGER_TABLE}>
            <THead>
              <TH>Date</TH>
              <TH className="max-sm:hidden">
                <span className="inline-flex items-center gap-1.5">
                  Who
                  <InfoTooltip text={PRECEDENCE} label="Whose hours apply" />
                </span>
              </TH>
              <TH>Hours</TH>
              {state.editable && (
                <TH>
                  <span className="sr-only">More</span>
                </TH>
              )}
            </THead>
            <TBody>
              {ordered.map((day) => {
                const label = dayLabel(day.date);
                const gone = day.date < today;
                return (
                  <TR
                    key={day.id}
                    {...(state.editable
                      ? {
                          interactive: true,
                          onClick: rowClick(() => editing.show(day)),
                        }
                      : {})}
                  >
                    <TDPrimary
                      title={
                        <span
                          className={gone ? "tabular text-muted" : "tabular"}
                        >
                          {state.editable ? (
                            <button
                              type="button"
                              aria-label={`Edit ${label}`}
                              onClick={() => editing.show(day)}
                            >
                              {label}
                            </button>
                          ) : (
                            label
                          )}
                        </span>
                      }
                      subtitle={
                        <>
                          <span className="block sm:hidden">
                            {specialDayWho(day)}
                          </span>
                          {day.note}
                        </>
                      }
                    />
                    <TD className="max-sm:hidden">{specialDayWho(day)}</TD>
                    <TD className="tabular">{specialDayHours(day)}</TD>
                    {state.editable && (
                      <TD align="right" className="w-12">
                        <RowMenu
                          label={`More for ${label}`}
                          items={[
                            {
                              label: "Delete",
                              tone: "danger",
                              onSelect: () => {
                                setRefused(null);
                                deleting.show(day);
                              },
                            },
                          ]}
                        />
                      </TD>
                    )}
                  </TR>
                );
              })}
            </TBody>
          </TableWrap>
        )}
      </LoadState>

      <SpecialDayEditor
        key={adding.key}
        open={adding.open}
        day={null}
        hours={hours}
        onClose={adding.close}
        onSave={async (body) => {
          await state.create(body);
          adding.close();
        }}
      />
      {editing.about && (
        <SpecialDayEditor
          key={editing.key}
          open={editing.open}
          day={editing.about}
          hours={hours}
          onClose={editing.close}
          onSave={async (_body, patch) => {
            if (editing.about) await state.update(editing.about.id, patch);
            editing.close();
          }}
        />
      )}

      <ConfirmDialog
        open={deleting.open}
        onClose={deleting.close}
        loading={busy}
        notice={refused}
        title={`Delete ${deleting.about ? dayLabel(deleting.about.date) : "this day"}?`}
        confirmLabel="Delete"
        body="It goes back to the usual hours."
        onConfirm={() => void confirmDelete()}
      />
    </>
  );
}

/* -------------------------------------------------------------------------- */

export function SpecialDayEditor({
  open,
  day,
  hours,
  onClose,
  onSave,
}: {
  open: boolean;
  /** Null when adding. */
  day: ApiSpecialDay | null;
  hours: Pick<CompanyHours, "start" | "end">;
  onClose: () => void;
  /**
   * Both bodies are built, and the caller sends the one that fits: the whole
   * day when adding, the part that can change when editing. Rejects with the
   * reason it was refused, and the dialog stays open.
   */
  onSave: (body: SpecialDayBody, patch: SpecialDayPatch) => Promise<void>;
}) {
  const editing = day !== null;
  const [date, setDate] = useState(day?.date ?? "");
  const [scope, setScope] = useState<SpecialDayScope>(day?.scope ?? "COMPANY");
  const [departmentId, setDepartmentId] = useState(day?.departmentId ?? "");
  const [employeeId, setEmployeeId] = useState(day?.employeeId ?? "");
  const [kind, setKind] = useState<Kind>(
    day ? (day.working ? "custom" : "off") : "off",
  );
  const [start, setStart] = useState(day?.start ?? hours.start);
  const [end, setEnd] = useState(day?.end ?? hours.end);
  const [note, setNote] = useState(day?.note ?? "");
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  /* Only asked for when a person or a department is being picked: an existing
     day is read-only about who, and "everybody" needs neither list. */
  const choosing = !editing && scope !== "COMPANY";
  const departments = useDepartments().flat;

  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const whoOk =
    editing ||
    scope === "COMPANY" ||
    (scope === "DEPARTMENT" ? departmentId !== "" : employeeId !== "");
  /* An end earlier than the start is a night shift. Only a window with no
     length, one that is not a time, or one past a plausible shift is refused. */
  const hoursProblem = kind === "off" ? null : windowProblem(start, end);
  const valid = dateOk && whoOk && hoursProblem === null;

  const save = async () => {
    setAttempted(true);
    if (!valid) return;
    const trimmed = note.trim();
    const hoursBody =
      kind === "custom"
        ? ({ working: true, start, end } as const)
        : ({ working: false } as const);
    const body: SpecialDayBody = {
      date,
      ...(scope === "DEPARTMENT" ? { departmentId } : {}),
      ...(scope === "PERSON" ? { employeeId } : {}),
      ...hoursBody,
      ...(trimmed ? { note: trimmed } : {}),
    };
    /* What can change on an existing day. A note that was there and is now empty
       is sent as an empty string, which is the one way to say "clear it" that
       needs no new type; absent would leave the old one. */
    const patch: SpecialDayPatch = {
      date,
      ...hoursBody,
      ...(trimmed ? { note: trimmed } : day?.note ? { note: "" } : {}),
    };
    setBusy(true);
    setRefused(null);
    try {
      await onSave(body, patch);
    } catch (caught) {
      setRefused(reasonOf(caught));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={day ? dayLabel(day.date) : "Add a special day"}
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
      <div className="flex flex-col gap-5">
        <Field
          label="Date"
          error={attempted && !dateOk ? "Choose a date" : undefined}
        >
          <Input
            type="date"
            value={date}
            autoFocus={!editing}
            onChange={(event) => {
              const next = event.target.value;
              setDate(next);
            }}
          />
        </Field>

        {editing ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-body-sm font-medium text-ink">Who</span>
            <span className="text-body-sm text-body">
              {day ? specialDayWho(day) : ""}
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <span className="text-body-sm font-medium text-ink">Who</span>
            <SegmentedControl
              label="Who"
              options={SCOPES}
              value={scope}
              onChange={setScope}
              className="self-start"
            />
            {choosing && scope === "DEPARTMENT" && (
              <Field
                label="Department"
                required
                hideLabel
                error={
                  attempted && departmentId === ""
                    ? "Choose a department"
                    : undefined
                }
              >
                <Select
                  value={departmentId}
                  placeholder="Choose one"
                  onChange={(event) => {
                    const next = event.target.value;
                    setDepartmentId(next);
                  }}
                >
                  {departments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {choosing && scope === "PERSON" && (
              <PersonSelect
                value={employeeId}
                onChange={setEmployeeId}
                error={
                  attempted && employeeId === "" ? "Choose a person" : undefined
                }
              />
            )}
          </div>
        )}

        <div className="flex flex-col gap-3">
          <span className="text-body-sm font-medium text-ink">Hours</span>
          <SegmentedControl
            label="Hours"
            options={KINDS}
            value={kind}
            onChange={setKind}
            className="self-start"
          />
          {kind === "custom" && (
            <>
              <FieldRow cols={2} phone="pair">
                <Field label="Starts">
                  <Input
                    type="time"
                    value={start}
                    onChange={(event) => {
                      const next = event.target.value;
                      setStart(next);
                    }}
                  />
                </Field>
                <Field label="Ends">
                  <Input
                    type="time"
                    value={end}
                    onChange={(event) => {
                      const next = event.target.value;
                      setEnd(next);
                    }}
                  />
                </Field>
              </FieldRow>
              {hoursProblem ? (
                <p className="text-body-sm text-danger-text">{hoursProblem}</p>
              ) : endsNextMorning(start, end) ? (
                <p className="text-body-sm text-muted">Ends the next morning</p>
              ) : null}
            </>
          )}
        </div>

        <Field label="Note" optional>
          <Input
            value={note}
            maxLength={200}
            placeholder="Stock count"
            onChange={(event) => {
              const next = event.target.value;
              setNote(next);
            }}
          />
        </Field>
        <Refusal>{refused}</Refusal>
      </div>
    </Modal>
  );
}

/**
 * Everybody, under their department. A native select with groups, so there is no
 * search box on a list this short and nothing here to learn.
 */
function PersonSelect({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (next: string) => void;
  error: string | undefined;
}) {
  const { people, loading } = usePeopleOptions(NO_PEOPLE);
  const groups = useMemo(() => groupByDepartment(people), [people]);
  return (
    <Field label="Person" required hideLabel {...(error ? { error } : {})}>
      <Select
        value={value}
        placeholder={loading ? "Loading" : "Choose one"}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next);
        }}
      >
        {groups.map((group) => (
          <optgroup key={group.name} label={group.name}>
            {group.people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </optgroup>
        ))}
      </Select>
    </Field>
  );
}
