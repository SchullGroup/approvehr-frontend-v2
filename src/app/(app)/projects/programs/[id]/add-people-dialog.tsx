"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Button, Field, Modal, Picker, Select } from "@/components/ui";
import { useProgram } from "@/components/projects/program-context";
import type { ProgramLevel } from "@/lib/projects/access";
import { LEVEL_LABEL, LEVEL_SENTENCE } from "@/lib/projects/terms";
import { useDepartments } from "@/lib/store/departments";
import { useProgramPeople } from "@/lib/store/programs";

type Chosen = {
  kind: "person" | "department";
  id: string;
  name: string;
  /** Who it lets in that is not in already. */
  peopleIds: string[];
};

const keyOf = (one: Pick<Chosen, "kind" | "id">) => `${one.kind}:${one.id}`;

/**
 * Lets people into a program: anybody by name, or a department's people in one
 * go, as many of each as are wanted, all at one level.
 *
 * A department lets in the people in it *now*. Nobody is added later because
 * the department grew, and the dialog says so while one is chosen. Anybody who
 * already has access keeps the level they have.
 */
export function AddPeopleDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { program, actions, people } = useProgram();
  const list = useProgramPeople(program.id, program.canManage);
  const departments = useDepartments();
  const [chosen, setChosen] = useState<Chosen[]>([]);
  const [level, setLevel] = useState<ProgramLevel>("READ");
  const [missing, setMissing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setChosen([]);
      setLevel("READ");
      setMissing(false);
      setFailure(null);
      setBusy(false);
    }
  }

  const already = new Set([
    program.leadId,
    ...(list.data?.people ?? []).map((p) => p.employeeId),
  ]);
  const taken = new Set(chosen.map(keyOf));
  const choices: Chosen[] = [
    ...departments.flat
      .filter((d) => !d.archived)
      .map((d) => ({
        kind: "department" as const,
        id: d.id,
        name: d.name,
        peopleIds: people.people
          .filter((p) =>
            p.departmentId
              ? p.departmentId === d.id
              : p.department === d.name,
          )
          .map((p) => p.id)
          .filter((id) => !already.has(id)),
      }))
      .filter((d) => d.peopleIds.length > 0),
    ...people.people
      .filter((p) => !already.has(p.id))
      .map((p) => ({
        kind: "person" as const,
        id: p.id,
        name: p.name,
        peopleIds: [p.id],
      })),
  ]
    .filter((one) => !taken.has(keyOf(one)))
    .sort(
      (a, b) =>
        a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name),
    );
  const total = new Set(chosen.flatMap((one) => one.peopleIds)).size;

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (chosen.length === 0) {
      setMissing(true);
      return;
    }
    setBusy(true);
    setFailure(null);
    let left = chosen;
    const persons = chosen.filter((one) => one.kind === "person");
    /* The people named go first: a department then leaves them as they are. */
    const steps = [
      ...(persons.length > 0
        ? [
            {
              done: persons,
              run: () =>
                actions.addPeople(
                  program,
                  persons.map((one) => one.id),
                  level,
                  { quiet: true },
                ),
            },
          ]
        : []),
      ...chosen
        .filter((one) => one.kind === "department")
        .map((one) => ({
          done: [one],
          run: () =>
            actions.addDepartment(program, one, level, one.peopleIds, {
              quiet: true,
            }),
        })),
    ];
    for (const step of steps) {
      const result = await step.run();
      if (!result.ok) {
        setFailure(result.message);
        setBusy(false);
        return;
      }
      /* What went in leaves the list, so trying again asks only for the rest. */
      left = left.filter((one) => !step.done.includes(one));
      setChosen(left);
    }
    setBusy(false);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add people"
      size="md"
      footer={
        <>
          {failure && (
            <p role="alert" className="mr-auto text-body-sm text-ink">
              {failure}
            </p>
          )}
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="add-people-to-program"
            variant="accent"
            loading={busy}
          >
            {total === 0
              ? "Add"
              : total === 1
                ? "Add 1 person"
                : `Add ${String(total)} people`}
          </Button>
        </>
      }
    >
      <form
        id="add-people-to-program"
        onSubmit={add}
        noValidate
        /* Room for the list of names to open in, so the dialog does not crop it. */
        className="min-h-80 space-y-4"
      >
        <div>
          <Field
            label="Person or department"
            required
            {...(missing
              ? { error: "Choose a person or a department." }
              : {})}
          >
            <Picker
              searchable
              value=""
              placeholder="Choose somebody"
              loading={people.loading || departments.loading}
              options={choices.map((one) => ({
                value: keyOf(one),
                label: one.name,
                hint:
                  one.kind === "department"
                    ? `Department, ${String(one.peopleIds.length)} ${one.peopleIds.length === 1 ? "person" : "people"}`
                    : (people.byId.get(one.id)?.jobTitle ?? ""),
              }))}
              onChange={(value) => {
                const one = choices.find((c) => keyOf(c) === value);
                if (!one) return;
                setChosen((now) => [...now, one]);
                setMissing(false);
                setFailure(null);
              }}
            />
          </Field>
          {chosen.length > 0 && (
            <ul className="mt-2 divide-y divide-line border-b border-line">
              {chosen.map((one) => (
                <li
                  key={keyOf(one)}
                  className="flex min-h-11 items-center gap-3 text-body-sm"
                >
                  <span className="min-w-0 flex-1 truncate font-medium text-ink">
                    {one.name}
                  </span>
                  {one.kind === "department" && (
                    <span className="tabular shrink-0 text-muted">
                      {one.peopleIds.length}{" "}
                      {one.peopleIds.length === 1 ? "person" : "people"}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={`Take off ${one.name}`}
                    disabled={busy}
                    onClick={() =>
                      setChosen((now) =>
                        now.filter((c) => keyOf(c) !== keyOf(one)),
                      )
                    }
                    className="-mr-2 flex size-9 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-text pointer-coarse:size-11"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {chosen.some((one) => one.kind === "department") && (
            <p className="mt-2 text-meta text-muted" role="status">
              People who join a department later are not added.
            </p>
          )}
        </div>
        <Field label="Access" help={LEVEL_SENTENCE[level]}>
          <Select
            value={level}
            onChange={(event) => setLevel(event.target.value as ProgramLevel)}
          >
            <option value="READ">{LEVEL_LABEL.READ}</option>
            <option value="WRITE">{LEVEL_LABEL.WRITE}</option>
          </Select>
        </Field>
      </form>
    </Modal>
  );
}
