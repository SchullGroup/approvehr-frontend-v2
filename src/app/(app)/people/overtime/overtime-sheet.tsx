"use client";

import { useCallback, useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  Avatar,
  Button,
  EmptyState,
  Input,
  LoadState,
  SentScene,
  StatusLine,
  SuccessDialog,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  STATUS_LABEL,
  monthLabel,
  overtimeApi,
  type OvertimeSheetPerson,
  type SheetHours,
} from "@/lib/api/overtime";
import type { OvertimePolicy } from "@/lib/overtime/derive";
import { useFetched } from "@/lib/use-fetched";
import { STATUS_TONE } from "./tone";

/** Past this many people, finding one is quicker than scrolling. */
const SEARCH_FROM = 10;

type Column = {
  /** Where typed hours go. */
  field: keyof SheetHours;
  /** Every kind paid at this rate, which is what the box shows. */
  fields: (keyof SheetHours)[];
  label: string;
  rate: number;
};

/**
 * A box for each rate, not for each kind of day: where weekends and public
 * holidays pay the same, there is nothing to tell apart.
 */
export function columnsFor(policy: OvertimePolicy): Column[] {
  const kinds = [
    ["weekdayMinutes", "Weekday", policy.weekdayRate],
    ["weekendMinutes", "Weekend", policy.weekendRate],
    ["holidayMinutes", "Holiday", policy.holidayRate],
  ] as const;
  const columns: Column[] = [];
  for (const [field, label, rate] of kinds) {
    const same = columns.find((column) => column.rate === rate);
    if (same) {
      same.fields.push(field);
      same.label = `${same.label} or ${label.toLowerCase()}`;
    } else columns.push({ field, fields: [field], label, rate });
  }
  if (columns.length === 1 && columns[0]) columns[0].label = "Hours";
  return columns;
}

/** Hours as typed, to minutes. "7.5" is seven and a half. Empty is none. */
export function minutesFrom(text: string): number {
  const value = Number(text.trim());
  return Number.isFinite(value) && value > 0 ? Math.round(value * 60) : 0;
}

const hoursText = (minutes: number) =>
  minutes === 0 ? "" : String(Math.round((minutes / 60) * 100) / 100);

const hoursWords = (minutes: number) => {
  const text = hoursText(minutes) || "0";
  return `${text} ${text === "1" ? "hour" : "hours"}`;
};

const peopleWords = (count: number) =>
  `${String(count)} ${count === 1 ? "person" : "people"}`;

/**
 * One month's overtime for the people somebody heads: a name, a box for the
 * hours, and one button that sends the lot for approval.
 *
 * Hours only. What an hour is worth is what somebody earns, and heading a
 * department does not show you that.
 */
export function OvertimeSheet({
  period,
  policy,
  onSent,
}: {
  period: string;
  policy: OvertimePolicy;
  /** After a send, for a list on the same page to read again. */
  onSent?: () => void;
}) {
  const load = useCallback(
    (signal: AbortSignal) => overtimeApi.sheet(period, signal),
    [period],
  );
  const { data, loading, error, reload } = useFetched(
    `overtime-sheet:${period}`,
    true,
    load,
  );
  const columns = useMemo(() => columnsFor(policy), [policy]);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [sent, setSent] = useState<{ people: number; minutes: number } | null>(
    null,
  );
  const [sentOpen, setSentOpen] = useState(false);

  const month = monthLabel(period);
  const people = data?.people ?? [];
  const locked = data?.closed === true;
  const needsApproval = data?.needsApproval ?? true;

  const keyOf = (person: OvertimeSheetPerson, column: Column) =>
    `${person.employeeId}:${column.field}`;
  const saved = (person: OvertimeSheetPerson, column: Column) =>
    column.fields.reduce((sum, field) => sum + person[field], 0);
  const textFor = (person: OvertimeSheetPerson, column: Column) =>
    typed[keyOf(person, column)] ?? hoursText(saved(person, column));

  /* A box nobody touched keeps the split it was saved with. */
  const hoursOf = (person: OvertimeSheetPerson): SheetHours => {
    const next: SheetHours = {
      weekdayMinutes: person.weekdayMinutes,
      weekendMinutes: person.weekendMinutes,
      holidayMinutes: person.holidayMinutes,
    };
    for (const column of columns) {
      const minutes = minutesFrom(textFor(person, column));
      if (minutes === saved(person, column)) continue;
      for (const field of column.fields) next[field] = 0;
      next[column.field] = minutes;
    }
    return next;
  };
  const totalOf = (hours: SheetHours) =>
    hours.weekdayMinutes + hours.weekendMinutes + hours.holidayMinutes;

  const rows = people.map((person) => ({ person, hours: hoursOf(person) }));
  const withHours = rows.filter((row) => totalOf(row.hours) > 0);
  const total = withHours.reduce((sum, row) => sum + totalOf(row.hours), 0);
  const changed = rows.filter(
    ({ person, hours }) =>
      hours.weekdayMinutes !== person.weekdayMinutes ||
      hours.weekendMinutes !== person.weekendMinutes ||
      hours.holidayMinutes !== person.holidayMinutes,
  );

  const needle = query.trim().toLowerCase();
  const shown = needle
    ? people.filter((person) => person.name.toLowerCase().includes(needle))
    : people;
  const departments = new Set(people.map((person) => person.department?.id));

  async function send() {
    setSending(true);
    setFailed(null);
    try {
      const result = await overtimeApi.sendSheet(
        period,
        changed.map(({ person, hours }) => ({
          employeeId: person.employeeId,
          ...hours,
        })),
      );
      setTyped({});
      reload();
      onSent?.();
      setSent(result);
      setSentOpen(true);
    } catch (caught) {
      setFailed(
        caught instanceof ApiError
          ? caught.message
          : "That did not send. Try again.",
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <LoadState
        loading={loading}
        error={error}
        subject={`the overtime for ${month}`}
        onRetry={reload}
        skeleton="table"
        hasData={people.length > 0}
      >
        {people.length === 0 ? (
          <EmptyState plain title="Nobody is in your department yet" />
        ) : (
          <div>
            <div className="flex items-end gap-4 pb-2">
              {people.length > SEARCH_FROM && (
                <Input
                  type="search"
                  value={query}
                  placeholder="Search"
                  aria-label="Search people"
                  icon={<Search aria-hidden="true" />}
                  className="w-full sm:w-56"
                  onChange={(event) => setQuery(event.target.value)}
                />
              )}
              <span className="hidden flex-1 sm:block" />
              {/* The heads of the boxes, once, where they line up. */}
              {columns.map((column) => (
                <span
                  key={column.field}
                  aria-hidden="true"
                  className="hidden w-32 shrink-0 text-right text-meta text-muted sm:block"
                >
                  {column.label}
                </span>
              ))}
            </div>

            <ul className="divide-y divide-line border-y border-line">
              {shown.map((person) => (
                <li
                  key={person.employeeId}
                  className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:gap-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar
                      name={person.name}
                      employeeId={person.employeeId}
                      size="sm"
                      tone="accent"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm">
                        <span className="truncate font-medium text-ink">
                          {person.name}
                        </span>
                        {person.status && (
                          <StatusLine tone={STATUS_TONE[person.status]}>
                            {STATUS_LABEL[person.status]}
                          </StatusLine>
                        )}
                      </div>
                      {person.status === "DECLINED" && person.declinedReason ? (
                        <p className="text-meta text-body">
                          {person.declinedReason}
                        </p>
                      ) : (
                        departments.size > 1 &&
                        person.department && (
                          <p className="text-meta text-muted">
                            {person.department.name}
                          </p>
                        )
                      )}
                    </div>
                  </div>
                  <div className="flex gap-3 sm:gap-4">
                    {columns.map((column) => (
                      <label
                        key={column.field}
                        className="flex flex-1 flex-col gap-1 sm:w-32 sm:flex-none"
                      >
                        <span className="text-meta text-muted sm:sr-only">
                          {column.label}
                        </span>
                        <Input
                          inputMode="decimal"
                          placeholder="0"
                          aria-label={`${column.label === "Hours" ? "Hours" : `${column.label} hours`} for ${person.name}`}
                          className="tabular text-right"
                          disabled={
                            locked || sending || person.status === "PAID"
                          }
                          value={textFor(person, column)}
                          onChange={(event) => {
                            const text = event.target.value.replace(
                              /[^\d.]/g,
                              "",
                            );
                            setFailed(null);
                            setTyped((was) => ({
                              ...was,
                              [keyOf(person, column)]: text,
                            }));
                          }}
                        />
                      </label>
                    ))}
                  </div>
                </li>
              ))}
              {shown.length === 0 && (
                <li className="py-6 text-body-sm text-muted">
                  Nobody by that name.
                </li>
              )}
            </ul>

            <div className="sticky bottom-0 -mt-px flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface py-4">
              <div>
                <p role="status" className="tabular text-body-sm text-muted">
                  {locked ? (
                    `${month} payroll is approved, so these are final.`
                  ) : total > 0 ? (
                    <>
                      <span className="font-semibold text-ink">
                        {hoursWords(total)}
                      </span>{" "}
                      for {peopleWords(withHours.length)}
                    </>
                  ) : (
                    "Hours worked in the month"
                  )}
                </p>
                {failed && (
                  <p role="alert" className="text-body-sm text-ink">
                    {failed}
                  </p>
                )}
              </div>
              {!locked && (
                <Button
                  variant="accent"
                  loading={sending}
                  disabled={changed.length === 0}
                  onClick={() => void send()}
                >
                  {needsApproval ? "Send for approval" : "Save"}
                </Button>
              )}
            </div>
          </div>
        )}
      </LoadState>

      <SuccessDialog
        open={sentOpen}
        onClose={() => setSentOpen(false)}
        scene={<SentScene />}
        title={needsApproval ? "Sent for approval" : `${month} overtime saved`}
        line={
          sent && sent.minutes > 0
            ? `${month}, ${hoursWords(sent.minutes)} for ${peopleWords(sent.people)}`
            : month
        }
        actions={
          <Button variant="accent" onClick={() => setSentOpen(false)}>
            Done
          </Button>
        }
      />
    </>
  );
}
