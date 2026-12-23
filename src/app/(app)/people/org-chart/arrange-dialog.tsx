"use client";

import { useState } from "react";
import { Button, ConfirmDialog, Field, Modal, Select } from "@/components/ui";
import type { Picking } from "./departments-tree";
import { subtreeIds, type ChartModel } from "./model";

/** What a dialog hands back: the write to make, and what to say once it is done. */
export type Arrangement =
  | { kind: "person"; personId: string; departmentId: string }
  | { kind: "department"; departmentId: string; parentId: string | null }
  | { kind: "head"; departmentId: string; headId: string | null }
  | { kind: "hide"; departmentId: string };

/**
 * The picker behind every menu item: the way to move something without dragging it.
 *
 * One list and one button, not a search and a multi-select: this moves one thing, and the list it
 * chooses from is the company's own departments. Moving many people at once has a screen of its
 * own, `/people/departments`.
 *
 * It stays open until the save has answered, so a refusal is read beside the button that was
 * pressed and nothing has to be chosen again.
 */
export function ArrangeDialog({
  picking,
  model,
  onClose,
  onSave,
}: {
  picking: Picking;
  model: ChartModel;
  onClose: () => void;
  /** Resolves to the server's refusal, or null once it is saved. */
  onSave: (what: Arrangement) => Promise<string | null>;
}) {
  /* It opens on how things are now, and there is nothing to save until that is changed. */
  const [asItIs] = useState(() =>
    picking.kind === "head"
      ? (picking.node.people.find(
          (person) => person.name === picking.node.department.headName,
        )?.id ?? "")
      : picking.kind === "department"
        ? (picking.node.department.parentId ?? "")
        : "",
  );
  const [choice, setChoice] = useState(asItIs);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function save(what: Arrangement) {
    setBusy(true);
    setProblem(null);
    const refused = await onSave(what);
    setBusy(false);
    if (refused === null) onClose();
    else setProblem(refused);
  }

  if (picking.kind === "hide") {
    const { id, name } = picking.node.department;
    return (
      <ConfirmDialog
        open
        onClose={() => {
          if (!busy) onClose();
        }}
        title={`Hide ${name}?`}
        body="It leaves the chart and nothing is deleted. You can bring it back from Departments. Move anyone still in it first."
        confirmLabel="Hide it"
        cancelLabel="Cancel"
        tone="primary"
        loading={busy}
        notice={problem}
        onConfirm={() => void save({ kind: "hide", departmentId: id })}
      />
    );
  }

  const form = formFor(picking, model);
  const cannot = form.options.length === 0 && picking.kind !== "department";
  return (
    <Modal
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      title={form.title}
      footer={
        cannot ? (
          <Button variant="accent" onClick={onClose}>
            Close
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="accent"
              disabled={choice === asItIs}
              loading={busy}
              onClick={() => void save(form.what(choice))}
            >
              {form.button}
            </Button>
          </>
        )
      }
    >
      {cannot ? (
        <p className="text-body-sm text-body">{form.nobody}</p>
      ) : (
        <div className="flex flex-col gap-4">
          <Field label={form.label} help={form.help}>
            <Select
              value={choice}
              onChange={(event) => {
                setProblem(null);
                setChoice(event.target.value);
              }}
            >
              <option value="">{form.none}</option>
              {form.options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
          </Field>
          {problem && (
            <p role="alert" className="text-body-sm text-ink">
              {problem}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

function formFor(
  picking: Exclude<Picking, { kind: "hide" }>,
  model: ChartModel,
): {
  title: string;
  label: string;
  help: string;
  /** The choice that is not one of the options. */
  none: string;
  nobody: string;
  button: string;
  options: { id: string; name: string }[];
  what: (choice: string) => Arrangement;
} {
  if (picking.kind === "person") {
    const { person } = picking;
    return {
      title: `Move ${person.name}`,
      label: "Department",
      help: "This changes the department on their record, which is what payroll reports by.",
      none: "Choose a department",
      nobody: "There is no other department yet.",
      button: "Move them",
      options: model.flat.filter(
        (department) => department.name !== person.department,
      ),
      what: (choice) => ({
        kind: "person",
        personId: person.id,
        departmentId: choice,
      }),
    };
  }
  const { department } = picking.node;
  if (picking.kind === "head") {
    return {
      title: `Who leads ${department.name}?`,
      label: "Head of department",
      help: "A head sees everybody beneath them, which is a wider set than their own direct reports.",
      none: "Nobody",
      nobody:
        "Nobody is in this department yet, so there is nobody to lead it. Move somebody in first.",
      button: "Save",
      /* Only people already in it: a head from outside sees a set of people they are not part of. */
      options: picking.node.people.map((person) => ({
        id: person.id,
        name: `${person.name} · ${person.jobTitle}`,
      })),
      what: (choice) => ({
        kind: "head",
        departmentId: department.id,
        headId: choice === "" ? null : choice,
      }),
    };
  }
  const own = subtreeIds(picking.node);
  return {
    title: `Move ${department.name}`,
    label: "Inside",
    help: "Everything under it moves with it. A department cannot go inside itself.",
    none: "Nothing, it is a top-level department",
    nobody: "",
    button: "Move it",
    options: model.flat.filter((candidate) => !own.has(candidate.id)),
    what: (choice) => ({
      kind: "department",
      departmentId: department.id,
      parentId: choice === "" ? null : choice,
    }),
  };
}
