"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  Disclosure,
  Field,
  FieldRow,
  Input,
  LoadState,
  Modal,
  SegmentedControl,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  payComponentsApi,
  rateFraction,
  type ApiPayComponent,
} from "@/lib/api/pay-components";
import { amountLine, basisOf, money, percent } from "@/lib/pay/flags";
import { amountPeriod } from "@/lib/pay/schedule";
import { amountFrom, amountText, koboFrom } from "@/lib/payroll/line-types";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { useAssignManyToComponent } from "@/lib/store/pay-components";
import { useToday } from "@/lib/use-today";
import { PeopleTicks } from "./people-ticks";
import { useComponentPeople } from "./use-component-people";

const failure = (caught: unknown) =>
  caught instanceof ApiError
    ? caught.message
    : "Something went wrong. Try again.";

const people = (count: number) =>
  `${String(count)} ${count === 1 ? "person" : "people"}`;

/** Whether the component has an amount or a rate of its own to pay everybody. */
export const hasOwnFigure = (component: ApiPayComponent): boolean =>
  component.basis === "FIXED"
    ? component.defaultAmountKobo !== null
    : component.defaultRate !== null;

/**
 * Everybody, or exactly the people ticked, at the component's own amount.
 *
 * Saving puts the newly ticked on it and takes the unticked off. Only for
 * somebody who may define a component: that is who the API lets say this.
 */
export function ChoosePeople({
  open,
  component,
  onClose,
  onSaved,
}: {
  open: boolean;
  component: ApiPayComponent;
  onClose: () => void;
  onSaved: () => void;
}) {
  const read = useComponentPeople(component.id, true);
  const data = read.data;
  const toast = useToast();
  const before = new Set(
    (data?.people ?? []).filter((p) => p.on).map((p) => p.employeeId),
  );
  /* What somebody has changed, over what the API said. */
  const [picked, setPicked] = useState<{
    everyone?: boolean;
    ticked?: Set<string>;
  }>({});
  const everyone = picked.everyone ?? data?.everyone ?? false;
  const ticked = picked.ticked ?? before;
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const changed =
    data !== null &&
    (everyone !== data.everyone ||
      (!everyone &&
        (before.size !== ticked.size ||
          [...ticked].some((id) => !before.has(id)))));

  async function save() {
    setSaving(true);
    setRefused(null);
    try {
      await payComponentsApi.setPeople(
        component.id,
        everyone
          ? { everyone: true }
          : { everyone: false, employeeIds: [...ticked] },
      );
      toast.push({
        title: "Saved",
        tone: "success",
        detail:
          "A payroll already worked out picks this up when you run it again.",
      });
      onSaved();
      onClose();
    } catch (caught) {
      setRefused(failure(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        component.kind === "ALLOWANCE"
          ? `Who gets ${component.name}?`
          : `Who pays ${component.name}?`
      }
      description={amountLine(component)}
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={!changed}
            onClick={() => void save()}
          >
            {everyone
              ? "Save for everyone"
              : ticked.size === 0
                ? "Save"
                : `Save for ${people(ticked.size)}`}
          </Button>
        </>
      }
    >
      <LoadState
        loading={read.loading}
        error={read.error}
        subject="the list of people"
        onRetry={read.reload}
        skeleton="list"
      >
        {data && (
          <div className="flex flex-col gap-5">
            {refused && <Callout tone="danger">{refused}</Callout>}
            <SegmentedControl
              label={`Who is on ${component.name}`}
              className="self-start"
              value={everyone ? "everyone" : "chosen"}
              onChange={(value) =>
                setPicked((was) => ({ ...was, everyone: value === "everyone" }))
              }
              options={[
                { value: "everyone", label: "Everyone" },
                { value: "chosen", label: "People I choose" },
              ]}
            />
            {!everyone && (
              <PeopleTicks
                people={data.people.map((person) => ({
                  id: person.employeeId,
                  name: person.name,
                  note: person.employeeNo,
                }))}
                ticked={ticked}
                onChange={(next) =>
                  setPicked((was) => ({ ...was, ticked: next }))
                }
                disabled={saving}
              />
            )}
          </div>
        )}
      </LoadState>
    </Modal>
  );
}

/**
 * One amount, one start and one end, for everybody ticked.
 *
 * For a component with no amount of its own, and for a few people who get a
 * different one. Somebody already on it is shown ticked and left as they are.
 */
export function GiveToPeople({
  open,
  component,
  onIt,
  onClose,
  onSaved,
}: {
  open: boolean;
  component: ApiPayComponent;
  /** Who is on it already. */
  onIt: ReadonlySet<string>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { assignToMany } = useAssignManyToComponent();
  const directory = useEmployeeDirectory({ pageSize: 200 });
  const toast = useToast();
  /* An explicit start, never left to the API. Left out, it defaults to the first
     of the current month **in UTC**, which in the first hours of a month in
     Lagos is last month, and for an allowance that counts from the day it is
     given that moves the whole count by a month. The company's own day is the
     one that is meant. */
  const today = useToday();
  const fixed = component.basis === "FIXED";
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [amount, setAmount] = useState("");
  const [rate, setRate] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const amountKobo = fixed ? koboFrom(amount) : null;
  const rateValue =
    !fixed && Number(rate) > 0 ? rateFraction(Number(rate)) : null;
  const own = hasOwnFigure(component);
  const blank = (fixed ? amount : rate).trim() === "";
  const broken = !blank && amountKobo === null && rateValue === null;
  const ready = ticked.size > 0 && !broken && (own || !blank);

  const each =
    amountKobo !== null
      ? `${money(amountKobo)} ${amountPeriod(component.schedule)}`
      : rateValue !== null
        ? `${percent(rateValue)} of ${basisOf(component.basis)}`
        : own
          ? amountLine(component)
          : null;

  async function give() {
    setBusy(true);
    setRefused(null);
    try {
      const result = await assignToMany(component.id, {
        employeeIds: [...ticked],
        ...(amountKobo !== null ? { amountKobo } : {}),
        ...(rateValue !== null ? { rate: rateValue } : {}),
        effectiveFrom: from || today,
        ...(to ? { effectiveTo: to } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      toast.push({
        title:
          result.assigned === 0
            ? `Everybody ticked was already on ${component.name}`
            : `${people(result.assigned)} added to ${component.name}`,
        tone: result.assigned === 0 ? "info" : "success",
        ...(result.assigned > 0 && result.alreadyAssigned.length > 0
          ? {
              detail: `Already on it: ${result.alreadyAssigned
                .map((row) => row.name)
                .join(", ")}.`,
            }
          : {}),
      });
      onSaved();
      onClose();
    } catch (caught) {
      setRefused(failure(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Add people to ${component.name}`}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={!ready}
            onClick={() => void give()}
          >
            {ticked.size === 0 ? "Add people" : `Add ${people(ticked.size)}`}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {refused && <Callout tone="danger">{refused}</Callout>}
        {fixed ? (
          <Field
            label={
              amountPeriod(component.schedule) === "per payment"
                ? "Amount each, per payment"
                : "Amount each, a month"
            }
            required={!own}
            {...(broken ? { error: "Enter an amount, such as 25,000" } : {})}
          >
            <Input
              inputMode="decimal"
              autoComplete="off"
              className="tabular"
              value={amount}
              disabled={busy}
              placeholder={
                component.defaultAmountKobo === null
                  ? "25,000"
                  : amountFrom(component.defaultAmountKobo)
              }
              onChange={(event) => setAmount(amountText(event.target.value))}
            />
          </Field>
        ) : (
          <Field
            label={`Share of ${basisOf(component.basis)}`}
            required={!own}
            {...(broken ? { error: "Enter a percentage, such as 5" } : {})}
          >
            <Input
              inputMode="decimal"
              autoComplete="off"
              className="tabular"
              value={rate}
              disabled={busy}
              suffix="%"
              placeholder={
                component.defaultRate === null
                  ? "5"
                  : percent(component.defaultRate).replace("%", "")
              }
              onChange={(event) => setRate(amountText(event.target.value))}
            />
          </Field>
        )}

        <LoadState
          loading={directory.loading}
          error={directory.error}
          subject="the list of people"
          onRetry={directory.reload}
          skeleton="list"
        >
          <PeopleTicks
            people={directory.employees.map((person) => {
              const already = onIt.has(person.id);
              return {
                id: person.id,
                name: `${person.firstName} ${person.lastName}`,
                note: already
                  ? "Already on it"
                  : person.department || undefined,
                fixed: already,
              };
            })}
            ticked={ticked}
            onChange={setTicked}
            disabled={busy}
          />
        </LoadState>

        <Disclosure
          title="Dates and a note"
          meta={
            <span className="text-body-sm text-muted">
              {from || to ? "Set" : "Starts today, no end"}
            </span>
          }
          region={false}
          keepMounted
          className="rounded-none border-x-0"
          buttonClassName="rounded-none px-0"
          panelClassName="flex flex-col gap-4 border-t-0 px-0 pt-1 pb-5"
        >
          <FieldRow phone="pair">
            <Field label="Starts">
              <Input
                type="date"
                value={from || today}
                disabled={busy}
                onChange={(event) => setFrom(event.target.value)}
              />
            </Field>
            <Field label="Ends">
              <Input
                type="date"
                value={to}
                disabled={busy}
                onChange={(event) => setTo(event.target.value)}
              />
            </Field>
          </FieldRow>
          <Field label="Note">
            <Input
              value={note}
              disabled={busy}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
        </Disclosure>

        {each && ticked.size > 0 && (
          <p className="text-body-sm text-ink">
            {`${ticked.size === 1 ? "They get" : "Each gets"} ${each}.`}
          </p>
        )}
      </div>
    </Modal>
  );
}
