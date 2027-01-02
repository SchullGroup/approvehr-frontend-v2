"use client";

import { useState } from "react";
import { X } from "lucide-react";
import {
  Button,
  Field,
  Input,
  Modal,
  Picker,
  RadioCard,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { offsiteApi, type ApiOffsiteStay } from "@/lib/api/offsite";
import { formatKobo } from "@/lib/api/payroll";
import { amountFrom, amountText, koboFrom } from "@/lib/payroll/line-types";
import { useCan } from "@/lib/permissions";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { announceClock } from "@/lib/store/attendance";
import { formatDay } from "@/lib/time";
import { daysBetween, daysToAnswerFor } from "./offsite-days";

const days = (count: number) =>
  `${String(count)} ${count === 1 ? "day" : "days"}`;

/**
 * Dates somebody works away, and what each day pays on top.
 *
 * The one thing it stops to ask is whether days in a month whose payroll is already approved were
 * paid another way. Added by hand, they must not be paid again; forgotten, they must be. Only a
 * person knows which.
 */
export function OffsiteDialog({
  open,
  stay,
  person,
  from: startOn = "",
  approvedThrough,
  lastPlace,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** Null when adding. */
  stay: ApiOffsiteStay | null;
  /** Adding for one person already chosen, such as from the list of who is not in. */
  person?: { id: string; name: string };
  from?: string;
  /** Null when not known: the server then says so, and the question is asked on Save. */
  approvedThrough: string | null;
  /** Where the last stay was, since a company usually has one place. */
  lastPlace: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const seesPay = useCan("VIEW_SALARIES");
  const [people, setPeople] = useState<{ id: string; name: string }[]>(
    person ? [person] : [],
  );
  const [place, setPlace] = useState(stay?.place ?? lastPlace ?? "Offshore");
  const [from, setFrom] = useState(stay?.startDate ?? startOn);
  const [to, setTo] = useState(stay?.endDate ?? "");
  const [bonus, setBonus] = useState(
    stay?.dailyBonusKobo ? amountFrom(stay.dailyBonusKobo) : "",
  );
  const [paid, setPaid] = useState<boolean | null>(null);
  /** Days the server says to answer for, when it knows of an approved payroll this form does not. */
  const [asked, setAsked] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dailyKobo = koboFrom(bonus);
  const badBonus = bonus.trim() !== "" && dailyKobo === null;
  const backwards = from !== "" && to !== "" && to < from;
  const dates = { startDate: from, endDate: to || null };
  const count = from && to && !backwards ? daysBetween(from, to) : 0;
  const changed =
    !stay ||
    stay.startDate !== from ||
    (stay.endDate ?? "") !== to ||
    (stay.dailyBonusKobo ?? null) !== dailyKobo;
  const toAnswer =
    seesPay && dailyKobo !== null && from && !backwards && changed
      ? daysToAnswerFor(dates, approvedThrough, stay) || asked
      : 0;
  const ready =
    (stay !== null || people.length > 0) &&
    place.trim() !== "" &&
    from !== "" &&
    !backwards &&
    !badBonus &&
    (toAnswer === 0 || paid !== null);

  async function save() {
    if (!ready || saving) return;
    setSaving(true);
    setError(null);
    const body = {
      place: place.trim(),
      ...dates,
      ...(seesPay ? { dailyBonusKobo: dailyKobo } : {}),
      ...(toAnswer > 0 && paid !== null ? { alreadyPaid: paid } : {}),
    };
    try {
      if (stay) await offsiteApi.change(stay.id, body);
      else
        await offsiteApi.add({
          ...body,
          employeeIds: people.map((person) => person.id),
        });
      announceClock();
      onSaved();
    } catch (caught) {
      setSaving(false);
      const owed = daysAskedAbout(caught);
      if (owed > 0) {
        setAsked(owed);
        return;
      }
      setError(
        caught instanceof ApiError
          ? caught.message
          : "That did not save. Try again.",
      );
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      title={stay ? `Change ${stay.name}'s dates` : "Add dates away"}
      size="md"
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={!ready || saving}
            onClick={() => void save()}
          >
            Save
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {!stay && <Who value={people} onChange={setPeople} />}
        <Field label="Where">
          <Input
            value={place}
            maxLength={60}
            onChange={(event) => setPlace(event.target.value)}
          />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="First day">
            <Input
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </Field>
          <Field
            label="Last day"
            optional
            {...(backwards
              ? { error: "This is before the first day." }
              : { help: "Leave blank if you do not know yet." })}
          >
            <Input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => setTo(event.target.value)}
            />
          </Field>
        </div>
        {seesPay && (
          <Field
            label="Bonus for each day"
            optional
            {...(badBonus
              ? { error: "Enter an amount." }
              : {
                  help: "Goes on their payslip by itself. Weekends count too.",
                })}
          >
            <Input
              inputMode="decimal"
              autoComplete="off"
              placeholder="₦"
              className="tabular"
              value={bonus}
              onChange={(event) => setBonus(amountText(event.target.value))}
            />
          </Field>
        )}

        {toAnswer > 0 && (
          <fieldset
            ref={intoView}
            className="motion-swap-in flex flex-col gap-3"
          >
            <legend className="mb-3 text-body-sm font-medium text-ink">
              {`${approvedThrough ? `Payroll up to ${formatDay(approvedThrough)} is approved.` : "Some of these days are in a month whose payroll is approved."} Was the bonus for ${toAnswer === 1 ? "that day" : `those ${days(toAnswer)}`} already paid?`}
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <RadioCard
                name="already-paid"
                label="Yes, already paid"
                description="Payroll will not pay it again."
                checked={paid === true}
                onChange={() => setPaid(true)}
              />
              <RadioCard
                name="already-paid"
                label="Not yet"
                description={`${formatKobo((dailyKobo ?? 0) * toAnswer)}${people.length > 1 ? " each" : ""} goes on the next payroll.`}
                checked={paid === false}
                onChange={() => setPaid(false)}
              />
            </div>
          </fieldset>
        )}

        {count > 0 && toAnswer === 0 && (
          <p role="status" className="tabular text-body-sm text-muted">
            {days(count)}
            {dailyKobo !== null &&
              `, ${formatKobo(dailyKobo * count)}${people.length > 1 ? " each" : ""}`}
          </p>
        )}
        {error && (
          <p role="alert" className="text-body-sm text-warning-text">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

/** Asked on Save, the question can land below the edge of a phone. */
const intoView = (node: HTMLElement | null) =>
  node?.scrollIntoView?.({ block: "nearest" });

/** The server refuses to guess whether days in an approved month were paid, and says how many. */
function daysAskedAbout(caught: unknown): number {
  if (!(caught instanceof ApiError)) return 0;
  const said = caught.details as { reason?: string; days?: number } | undefined;
  return said?.reason === "say_if_already_paid" ? (said.days ?? 0) : 0;
}

/** One search box that adds people to a short list, since a crew usually goes together. */
function Who({
  value,
  onChange,
}: {
  value: { id: string; name: string }[];
  onChange: (next: { id: string; name: string }[]) => void;
}) {
  const { employees, loading } = useEmployeeDirectory({ pageSize: 200 });
  const chosen = new Set(value.map((person) => person.id));
  return (
    <Field label="Who">
      <div className="flex flex-col gap-2.5">
        {value.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Chosen">
            {value.map((person) => (
              <li
                key={person.id}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-canvas py-0.5 pr-1 pl-2.5 text-body-sm text-ink"
              >
                {person.name}
                <button
                  type="button"
                  className="cursor-pointer rounded-full p-1 text-muted hover:text-ink"
                  aria-label={`Remove ${person.name}`}
                  onClick={() =>
                    onChange(value.filter((one) => one.id !== person.id))
                  }
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <Picker
          value=""
          loading={loading}
          searchable
          aria-label="Who"
          placeholder={
            value.length > 0 ? "Add another person" : "Find a person"
          }
          options={employees
            .filter((person) => !chosen.has(person.id))
            .map((person) => ({
              value: person.id,
              label: `${person.firstName} ${person.lastName}`,
              hint: person.jobTitle,
            }))}
          onChange={(id) => {
            const person = employees.find((one) => one.id === id);
            if (person) {
              onChange([
                ...value,
                { id, name: `${person.firstName} ${person.lastName}` },
              ]);
            }
          }}
        />
      </div>
    </Field>
  );
}
