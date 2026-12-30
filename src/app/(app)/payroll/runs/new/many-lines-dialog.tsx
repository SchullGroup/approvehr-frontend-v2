"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  Avatar,
  Button,
  Field,
  Input,
  Modal,
  SegmentedControl,
  Spinner,
} from "@/components/ui";
import { LineTypePicker } from "@/components/payroll/line-type-picker";
import { ApiError } from "@/lib/api/client";
import { formatKobo, payrollApi } from "@/lib/api/payroll";
import {
  amountFrom,
  amountText,
  koboFrom,
  sameType,
  type LineKind,
} from "@/lib/payroll/line-types";
import { useLineTypes } from "@/lib/payroll/use-line-types";

type SavedLine = {
  employeeId: string;
  amountKobo: number;
  reason: string | null;
};

const WORD = { bonus: "Bonus", deduction: "Deduction" } as const;

/** Past this many people, a way to find one is quicker than scrolling. */
const SEARCH_FROM = 8;

/**
 * One bonus or deduction, for everybody who gets it.
 *
 * A production bonus is different for every person and is only known when the
 * month is worked out, so this is a list of people with a box each. Boxes left
 * empty are people who do not get it.
 */
export function ManyLinesDialog({
  runId,
  people,
  me,
  bonuses,
  onClose,
  onSaved,
}: {
  runId: string;
  people: readonly { employeeId: string; name: string }[];
  /** Nobody adds to their own pay. */
  me: string | null;
  /** False when the company does not pay bonuses through payroll. */
  bonuses: boolean;
  onClose: () => void;
  onSaved: (summary: string) => void;
}) {
  const [kind, setKind] = useState<LineKind>(bonuses ? "bonus" : "deduction");
  const { types, remember } = useLineTypes(kind);
  const [name, setName] = useState("");
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [saved, setSaved] = useState<{
    kind: LineKind;
    lines: readonly SavedLine[];
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [unnamed, setUnnamed] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    payrollApi
      .lineList(runId, kind, controller.signal)
      .then((lines) => setSaved({ kind, lines }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setFailed(
          error instanceof ApiError
            ? error.message
            : "What is already on this payroll could not be read. Try again.",
        );
      });
    return () => controller.abort();
  }, [runId, kind]);

  const ready = saved?.kind === kind;
  /* What each person already has of this one, so it is edited, not added twice. */
  const already = useMemo(() => {
    const byPerson = new Map<string, number>();
    for (const line of ready ? saved.lines : []) {
      if (!line.reason || !sameType(line.reason, name)) continue;
      byPerson.set(
        line.employeeId,
        (byPerson.get(line.employeeId) ?? 0) + line.amountKobo,
      );
    }
    return byPerson;
  }, [ready, saved, name]);

  const textFor = (id: string) => {
    const had = already.get(id);
    return typed[id] ?? (had === undefined ? "" : amountFrom(had));
  };
  const koboFor = (id: string) => koboFrom(textFor(id)) ?? 0;

  const others = people.filter((person) => person.employeeId !== me);
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? others.filter((person) => person.name.toLowerCase().includes(needle))
    : others;
  const given = others.filter((person) => koboFor(person.employeeId) > 0);
  const total = given.reduce(
    (sum, person) => sum + koboFor(person.employeeId),
    0,
  );
  const changed = others.filter(
    (person) =>
      koboFor(person.employeeId) !== (already.get(person.employeeId) ?? 0),
  );
  const usual = types.find((type) => type.name === name)?.amountKobo ?? null;

  async function save() {
    const called = name.trim();
    if (!called) {
      setUnnamed(true);
      return;
    }
    if (changed.length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    setFailed(null);
    try {
      /* Under the name they already have it by, so it is replaced and not
         added beside itself in another spelling. */
      const stored =
        saved?.lines.find(
          (line) => line.reason && sameType(line.reason, called),
        )?.reason ?? called;
      await payrollApi.setLineType(runId, {
        kind,
        name: stored,
        amounts: changed.map((person) => ({
          employeeId: person.employeeId,
          amountKobo: koboFor(person.employeeId),
        })),
      });
      void remember([called]);
      onSaved(
        total > 0
          ? `${stored}: ${formatKobo(total)} for ${String(given.length)} ${given.length === 1 ? "person" : "people"}`
          : `${stored} taken off`,
      );
      onClose();
    } catch (error) {
      setSaving(false);
      setFailed(
        error instanceof ApiError
          ? error.message
          : "That did not save. Try again.",
      );
    }
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!saving) onClose();
      }}
      title={bonuses ? "Add a bonus or deduction" : "Add a deduction"}
      size="md"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <p className="tabular text-body-sm text-muted" role="status">
            {given.length > 0 && (
              <>
                <span className="font-semibold text-ink">
                  {formatKobo(total)}
                </span>{" "}
                for {given.length} {given.length === 1 ? "person" : "people"}
              </>
            )}
          </p>
          <div className="ml-auto flex gap-2">
            <Button variant="ghost" disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="accent"
              loading={saving}
              disabled={!ready}
              onClick={() => void save()}
            >
              Save
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {bonuses && (
          <SegmentedControl
            label="Bonus or deduction"
            className="self-start"
            options={[
              { value: "bonus", label: "Bonus" },
              { value: "deduction", label: "Deduction" },
            ]}
            value={kind}
            onChange={(next) => {
              setKind(next);
              setName("");
              setTyped({});
              setUnnamed(false);
              setFailed(null);
            }}
          />
        )}

        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-52 flex-1">
            <Field
              label={WORD[kind]}
              error={
                unnamed && !name.trim()
                  ? "Choose one or type a name."
                  : undefined
              }
            >
              <LineTypePicker
                key={kind}
                kind={kind}
                types={types}
                value={name}
                disabled={saving}
                onChange={setName}
              />
            </Field>
          </div>
          {usual !== null && (
            <Button
              variant="secondary"
              disabled={saving}
              onClick={() =>
                setTyped((was) => ({
                  ...was,
                  ...Object.fromEntries(
                    shown.map((person) => [
                      person.employeeId,
                      amountFrom(usual),
                    ]),
                  ),
                }))
              }
            >
              {formatKobo(usual)} for {needle ? "these" : "everyone"}
            </Button>
          )}
        </div>

        {others.length > SEARCH_FROM && (
          <Input
            type="search"
            value={query}
            placeholder="Search"
            aria-label="Search people"
            icon={<Search aria-hidden="true" />}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}

        {failed && (
          <p role="alert" className="text-body-sm text-warning-text">
            {failed}
          </p>
        )}

        {ready ? (
          <ul className="divide-y divide-line">
            {shown.map((person) => (
              <li
                key={person.employeeId}
                className="flex items-center gap-3 py-2.5"
              >
                <Avatar
                  name={person.name}
                  employeeId={person.employeeId}
                  size="sm"
                />
                <span className="min-w-0 flex-1 truncate text-body-sm font-medium text-ink">
                  {person.name}
                </span>
                <Input
                  inputMode="decimal"
                  placeholder="₦0"
                  aria-label={`${WORD[kind]} for ${person.name}`}
                  className="tabular w-36 text-right"
                  disabled={saving}
                  value={textFor(person.employeeId)}
                  onChange={(event) => {
                    const text = amountText(event.target.value);
                    setTyped((was) => ({ ...was, [person.employeeId]: text }));
                  }}
                />
              </li>
            ))}
            {shown.length === 0 && (
              <li className="py-6 text-center text-body-sm text-muted">
                Nobody by that name.
              </li>
            )}
          </ul>
        ) : (
          !failed && (
            <div className="flex justify-center py-8">
              <Spinner />
            </div>
          )
        )}
      </div>
    </Modal>
  );
}
