"use client";

import { useEffect, useState } from "react";
import {
  Avatar,
  Button,
  Field,
  Input,
  ApprovalMark,
  Modal,
  Picker,
  Select,
  Working,
} from "@/components/ui";
import { AccountVerificationHint } from "@/components/payments/account-verification";
import { PayField, type PaidPer } from "@/components/people/pay";
import { formatKobo, naira, type DayRate } from "@/lib/api/payroll";
import { koboFrom } from "@/lib/payroll/line-types";
import { NIGERIAN_BANKS } from "@/lib/reference/banks";
import { NIGERIAN_STATES } from "@/lib/reference/lists";
import { useGrades } from "@/lib/store/grades";
import { useOpenSession } from "@/lib/use-open-session";

/** What a person is missing. */
export type Need = "bank" | "pay" | "days" | "state";

export type PersonToSort = {
  employeeId: string;
  name: string;
  department: string;
  salaryGradeId?: string | null;
  needs: readonly Need[];
};

/** What gets written to somebody's record. */
export type SortedDetails = {
  bankName?: string;
  bankAccount?: string;
  grossMonthly?: number;
  dailyRate?: number;
  salaryGradeId?: string;
  taxState?: string;
};

/** Whole days, for this payroll only. Never on the record. */
export type SortedDays = number | null;

/** Kept on the payroll, so "why was Grace not paid?" has an answer later. */
const LEFT_OFF: Record<"bank" | "pay" | "days", string> = {
  bank: "No account number was on file when this payroll was checked.",
  pay: "No pay was on file when this payroll was checked.",
  days: "The days they worked were not entered on this payroll.",
};

const BANKS = NIGERIAN_BANKS.map((bank) => ({
  value: bank.label,
  label: bank.label,
}));

/** "31" for July. The period is the month's first day. */
const daysIn = (period: string) => {
  const [year, month] = period.split("-").map(Number);
  return new Date(Date.UTC(year!, month!, 0)).getUTCDate();
};

type Props = {
  open: boolean;
  onClose: () => void;
  people: readonly PersonToSort[];
  /** May add to people's records. Without it they can only be left off. */
  canEdit: boolean;
  /** The month being paid, `YYYY-MM-DD`. */
  period: string;
  /** The days they were at work, to start the box from. */
  daysOf: (employeeId: string, signal: AbortSignal) => Promise<DayRate>;
  /** Saves to the person's record, and their days to this payroll. Throws with the server's own sentence. */
  onSave: (
    employeeId: string,
    details: SortedDetails,
    days: SortedDays,
  ) => Promise<void>;
  /** Leaves them off this payroll only. */
  onLeaveOff: (employeeId: string, reason: string) => Promise<void>;
  /** Works the payroll out again, once, after the last person. */
  onChanged: () => void;
  /** The payroll is being worked out again. */
  updating: boolean;
  /** Where to go from here, once everybody is done. */
  next: { label: string; onSelect: () => void } | null;
};

/**
 * What is missing on a payroll, one person at a time.
 *
 * It replaced a card of warnings with a button each. Most of what is missing is
 * ordinary, a new starter with no account number, so it is asked for the way a
 * form asks: here is who, here is the box, and "leave them off" beside it for
 * when the answer is not to hand. Nobody is sent to another page and back.
 */
export function SortOutDialog(props: Props) {
  const session = useOpenSession(props.open);
  return <SortOut key={session} {...props} />;
}

function SortOut({
  open,
  onClose,
  people: given,
  canEdit,
  period,
  daysOf,
  onSave,
  onLeaveOff,
  onChanged,
  updating,
  next,
}: Props) {
  /* Who there was when it opened. The payroll is worked out again underneath
     and drops people from the list as they are dealt with. */
  const [people] = useState(given);
  const [at, setAt] = useState(0);
  const [saved, setSaved] = useState(0);
  const [leftOff, setLeftOff] = useState(0);
  const [skipped, setSkipped] = useState<readonly string[]>([]);
  /** The last state chosen, offered for the next person. */
  const [state, setState] = useState("");
  const person = people[at];
  const changed = saved + leftOff > 0;

  const step = (to: number) => {
    setAt(to);
    if (to >= people.length && changed) onChanged();
  };

  function close() {
    /* Leaving half way keeps what was done, so the payroll has to catch up. */
    if (person && changed) onChanged();
    onClose();
  }

  const title =
    people.length === 1
      ? "Sort out 1 person"
      : `Sort out ${String(people.length)} people`;

  if (!person) {
    const left = people.length - saved - leftOff;
    const done = [
      saved > 0 && `${String(saved)} updated`,
      leftOff > 0 && `${String(leftOff)} left off this payroll`,
      left > 0 && `${String(left)} skipped`,
    ].filter(Boolean);
    return (
      <Modal
        open={open}
        onClose={onClose}
        title={title}
        size="md"
        footer={
          updating ? undefined : left > 0 && skipped.length > 0 ? (
            <Button onClick={onClose}>Done</Button>
          ) : (
            <>
              {next && (
                <Button variant="ghost" onClick={onClose}>
                  Close
                </Button>
              )}
              <Button variant="accent" onClick={next?.onSelect ?? onClose}>
                {next?.label ?? "Done"}
              </Button>
            </>
          )
        }
      >
        <div className="flex min-h-64 flex-col items-center justify-center text-center">
          {updating ? (
            <Working title="Updating the payroll" size={104} />
          ) : (
            <div
              key="done"
              role="status"
              className="motion-swap-in flex flex-col items-center"
            >
              <ApprovalMark state={left > 0 ? "part" : "done"} size={104} />
              <p className="mt-6 text-h4 text-ink">
                {left > 0 ? "Saved so far" : "That is everybody"}
              </p>
              <p className="mt-1 text-body-sm text-muted">{done.join(", ")}</p>
            </div>
          )}
        </div>
      </Modal>
    );
  }

  /* People after this one who need only a state, for "use it for the rest". */
  const restNeedState = people
    .slice(at + 1)
    .filter((row) => row.needs.length === 1 && row.needs[0] === "state");

  return (
    <PersonStep
      key={person.employeeId}
      open={open}
      title={title}
      at={at}
      of={people.length}
      person={person}
      canEdit={canEdit}
      period={period}
      daysOf={daysOf}
      startState={state}
      rest={
        restNeedState.length === people.length - at - 1
          ? restNeedState.length
          : 0
      }
      onClose={close}
      onSkip={() => {
        setSkipped((was) => [...was, person.employeeId]);
        step(at + 1);
      }}
      onLeaveOff={async (reason) => {
        await onLeaveOff(person.employeeId, reason);
        setLeftOff((n) => n + 1);
        setAt(at + 1);
        if (at + 1 >= people.length) onChanged();
      }}
      onSave={async (details, days, forEverybody) => {
        await onSave(person.employeeId, details, days);
        if (details.taxState) setState(details.taxState);
        const others = forEverybody ? restNeedState : [];
        for (const row of others) {
          await onSave(row.employeeId, { taxState: details.taxState! }, null);
        }
        setSaved((n) => n + 1 + others.length);
        const to = at + 1 + others.length;
        setAt(to);
        if (to >= people.length) onChanged();
      }}
    />
  );
}

function PersonStep({
  open,
  title,
  at,
  of,
  person,
  canEdit: mayEdit,
  period,
  daysOf,
  startState,
  rest,
  onClose,
  onSkip,
  onLeaveOff,
  onSave,
}: {
  open: boolean;
  title: string;
  at: number;
  of: number;
  person: PersonToSort;
  canEdit: boolean;
  period: string;
  daysOf: Props["daysOf"];
  startState: string;
  /** How many after this one need only a state. */
  rest: number;
  onClose: () => void;
  onSkip: () => void;
  onLeaveOff: (reason: string) => Promise<void>;
  onSave: (
    details: SortedDetails,
    days: SortedDays,
    forEverybody: boolean,
  ) => Promise<void>;
}) {
  /* Days are entered on the payroll, not the record, so whoever runs payroll may give them. */
  const canEdit = mayEdit || person.needs.every((need) => need === "days");
  const needs = (need: Need) =>
    (mayEdit || need === "days") && person.needs.includes(need);
  const grades = useGrades({ pageSize: 100 });
  const [bankName, setBankName] = useState("");
  const [account, setAccount] = useState("");
  const [pay, setPay] = useState("");
  const [per, setPer] = useState<PaidPer>("month");
  const [rate, setRate] = useState<DayRate | null>(null);
  /** Null until somebody types, so the days they were at work can arrive late. */
  const [typedDays, setTypedDays] = useState<string | null>(null);
  const [grade, setGrade] = useState(person.salaryGradeId ?? "");
  const [taxState, setTaxState] = useState(startState);
  const [busy, setBusy] = useState<"save" | "rest" | "leave" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const digits = account.replace(/\s/g, "");
  const amount = (koboFrom(pay) ?? 0) / 100;
  const byDay = needs("days") || (needs("pay") && per === "day");
  const longest = daysIn(period);
  const text =
    typedDays ?? (rate && rate.daysAtWork ? String(rate.daysAtWork) : "");
  const days = /^\d{1,2}$/.test(text.trim()) ? Number(text) : null;
  const goodDays = days !== null && days <= longest;
  const aDay = needs("pay") ? (koboFrom(pay) ?? 0) : (rate?.dailyRateKobo ?? 0);

  useEffect(() => {
    if (!byDay) return;
    const controller = new AbortController();
    /* Only somewhere to start from: without it the box is simply empty. */
    daysOf(person.employeeId, controller.signal).then(setRate, () => undefined);
    return () => controller.abort();
  }, [byDay, daysOf, person.employeeId]);
  /* PAYE state never holds a payroll up, so it can wait when it is asked for
     beside something that does. */
  const optionalState = person.needs.length > 1;
  const ready =
    (!needs("bank") || (bankName !== "" && /^\d{10}$/.test(digits))) &&
    (!needs("pay") || amount > 0) &&
    (!byDay || goodDays) &&
    (!needs("state") || optionalState || taxState !== "");
  const blocks = person.needs.includes("bank")
    ? "bank"
    : person.needs.includes("pay")
      ? "pay"
      : person.needs.includes("days")
        ? "days"
        : null;
  const last = at === of - 1;

  async function run(
    kind: "save" | "rest" | "leave",
    act: () => Promise<void>,
  ) {
    setBusy(kind);
    setError(null);
    try {
      await act();
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : "That did not save. Try again.",
      );
      setBusy(null);
    }
  }

  const save = (forEverybody = false) => {
    if (!ready || busy) return;
    void run(forEverybody ? "rest" : "save", () =>
      onSave(
        {
          ...(needs("bank") ? { bankName, bankAccount: digits } : {}),
          ...(needs("pay")
            ? per === "day"
              ? { dailyRate: amount }
              : { grossMonthly: amount }
            : {}),
          ...(needs("pay") && grade ? { salaryGradeId: grade } : {}),
          ...(needs("state") && taxState ? { taxState } : {}),
        },
        byDay ? days : null,
        forEverybody,
      ),
    );
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={title}
      size="md"
      footer={
        <>
          {(!blocks || !canEdit) && (
            <Button variant="ghost" disabled={busy !== null} onClick={onSkip}>
              Skip
            </Button>
          )}
          {blocks && (
            <Button
              variant={canEdit ? "ghost" : "accent"}
              loading={busy === "leave"}
              disabled={busy !== null}
              onClick={() =>
                void run("leave", () => onLeaveOff(LEFT_OFF[blocks]))
              }
            >
              Leave off this payroll
            </Button>
          )}
          {canEdit && (
            <Button
              variant="accent"
              loading={busy === "save"}
              disabled={!ready || busy !== null}
              onClick={() => save()}
            >
              {last ? "Save" : "Save and next"}
            </Button>
          )}
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (canEdit) save();
        }}
      >
        {of > 1 && (
          <div>
            <p className="sr-only">
              Person {at + 1} of {of}
            </p>
            <div aria-hidden="true" className="flex gap-1">
              {Array.from({ length: of }, (_, i) => (
                <span
                  key={i}
                  className={`h-1 flex-1 rounded-full transition-colors duration-300 ${
                    i <= at ? "bg-accent" : "bg-line"
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        <div className="motion-swap-in flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <Avatar
              name={person.name}
              employeeId={person.employeeId}
              tone="accent"
            />
            <div className="min-w-0">
              <p className="truncate text-body-md font-semibold text-ink">
                {person.name}
              </p>
              {person.department && person.department !== "—" && (
                <p className="text-body-sm text-muted">{person.department}</p>
              )}
            </div>
          </div>

          {!canEdit && blocks && (
            <p className="text-body-sm text-body">
              {blocks === "bank"
                ? "No account number on their record."
                : "No pay on their record."}
            </p>
          )}

          {needs("bank") && (
            <>
              <Field label="Bank">
                <Picker
                  value={bankName}
                  onChange={setBankName}
                  options={BANKS}
                  placeholder="Choose their bank"
                />
              </Field>
              <Field
                label="Account number"
                {...(digits.length > 0 && !/^\d+$/.test(digits)
                  ? { error: "Digits only." }
                  : {})}
              >
                <Input
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={10}
                  placeholder="10 digits"
                  value={account}
                  onChange={(event) => {
                    setAccount(event.target.value);
                    setError(null);
                  }}
                />
              </Field>
              <AccountVerificationHint
                bankName={bankName}
                accountNumber={digits}
              />
            </>
          )}

          {needs("pay") && (
            <>
              {/* A company with no salary grades is not asked for one. */}
              {grades.on && grades.rows.length > 0 && (
                <Field label="Salary grade" optional>
                  <Select
                    value={grade}
                    onChange={(event) => {
                      const picked = grades.rows.find(
                        (row) => row.id === event.target.value,
                      );
                      setGrade(event.target.value);
                      if (picked && !pay && per === "month") {
                        setPay(String(naira(picked.midGrossKobo)));
                      }
                    }}
                  >
                    <option value="">No grade</option>
                    {grades.rows.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.code} {row.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              <PayField
                per={per}
                onPer={setPer}
                placeholder="₦"
                value={pay}
                onChange={(event) => {
                  setPay(event.target.value);
                  setError(null);
                }}
              />
            </>
          )}

          {byDay && (
            <Field
              label="Days worked this month"
              {...(text.trim() !== "" && !goodDays
                ? {
                    error:
                      days === null
                        ? "Whole days only."
                        : `This month has ${String(longest)} days.`,
                  }
                : {})}
            >
              <Input
                inputMode="numeric"
                autoComplete="off"
                className="tabular"
                placeholder={`0 to ${String(longest)}`}
                value={text}
                onChange={(event) => {
                  setTypedDays(event.target.value);
                  setError(null);
                }}
              />
            </Field>
          )}
          {byDay && goodDays && aDay > 0 && (
            <p role="status" className="tabular text-body-sm text-muted">
              {`${formatKobo(aDay * days)} before deductions`}
            </p>
          )}

          {needs("state") && (
            <Field
              label="State they pay tax in"
              {...(optionalState ? { optional: true } : {})}
            >
              <Select
                value={taxState}
                onChange={(event) => setTaxState(event.target.value)}
              >
                <option value="">Choose a state</option>
                {NIGERIAN_STATES.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          {!blocks && taxState !== "" && rest > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              loading={busy === "rest"}
              disabled={busy !== null}
              onClick={() => save(true)}
            >
              {rest === 1
                ? `Use ${taxState} for the last person too`
                : `Use ${taxState} for the other ${String(rest)} too`}
            </Button>
          )}

          {error && (
            <p role="alert" className="text-body-sm text-warning-text">
              {error}
            </p>
          )}
        </div>
      </form>
    </Modal>
  );
}
