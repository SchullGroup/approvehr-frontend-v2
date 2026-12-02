"use client";

import { useState } from "react";
import { Button, Checkbox, Modal } from "@/components/ui";
import { useOpenSession } from "@/lib/use-open-session";
import {
  ALL_DEPARTMENTS,
  departmentScopeLabel,
  sameDepartments,
  type DepartmentChoice,
} from "@/lib/performance/section-audience";

/**
 * Which departments something is asked of: one button that says it, and a small dialog to change it.
 *
 * It decides nothing about what is allowed. A child can narrow its parent's departments and never widen
 * them, and the API refuses a wider one in its own sentence; what this does is offer only the parent's
 * departments (`offered`, worked out by `offeredDepartments`) and say why beside the button
 * (`reason`), so nobody is handed a choice whose one outcome is a refusal. The departments are the
 * company's live ones, archived ones left out, and a department that is already on the list but not in
 * `offered` stays on it until somebody takes it off.
 *
 * ## Absent is not "all"
 *
 * The caller draws this only where the server sent a list at all (`departmentScopeOf`). An empty list is
 * every department and reads that way; with the company's list not in yet a list reads as a count, never
 * as "all".
 *
 * ## A new form every time it opens
 *
 * The dialog holds what was ticked, and starts again each time it opens (`useOpenSession`), so what was
 * ticked for one row and cancelled is never left ticked for the next.
 */
export function DepartmentScope({
  name,
  value,
  offered,
  known,
  disabled,
  reason,
  showLabel = true,
  onSave,
}: {
  /** What it is asked of, for the button's name and the dialog's title: "Core competencies". */
  name: string;
  /** The ids it is asked of now. Empty is every department. */
  value: readonly string[];
  /** The departments that may be chosen. */
  offered: readonly DepartmentChoice[];
  /** The company's own list, to name what is chosen. `null` while it is not in. */
  known: readonly DepartmentChoice[] | null;
  disabled: boolean;
  /** Why the choices are fewer than all of them, said beside the button. */
  reason?: string | null;
  /**
   * Whether the word **Departments** is drawn before the button. A row that draws its own label for
   * every control (the framework editor's) turns it off, so the word is not said twice.
   */
  showLabel?: boolean;
  /**
   * Saves the new list. Resolves `null` when it went in, and the server's own sentence where it was
   * refused: the dialog then stays open, with what was ticked, and says it where the choice is made.
   */
  onSave: (ids: string[]) => Promise<string | null>;
}) {
  const [open, setOpen] = useState(false);
  const label = departmentScopeLabel(value, known) ?? ALL_DEPARTMENTS;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {showLabel && <span>Departments</span>}
      {/* The name begins with the words drawn on the button, then says whose they are, because there
          is one of these on every row. */}
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={disabled}
        aria-label={`${label}, departments for ${name}`}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      {reason && <span>{reason}</span>}
      <DepartmentDialog
        open={open}
        onClose={() => setOpen(false)}
        name={name}
        value={value}
        offered={offered}
        onSave={async (ids) => {
          const problem = await onSave(ids);
          if (problem === null) setOpen(false);
          return problem;
        }}
      />
    </span>
  );
}

function DepartmentDialog(props: {
  open: boolean;
  onClose: () => void;
  name: string;
  value: readonly string[];
  offered: readonly DepartmentChoice[];
  onSave: (ids: string[]) => Promise<string | null>;
}) {
  const session = useOpenSession(props.open);
  return <DepartmentDialogForm key={session} {...props} />;
}

function DepartmentDialogForm({
  open,
  onClose,
  name,
  value,
  offered,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  name: string;
  value: readonly string[];
  offered: readonly DepartmentChoice[];
  onSave: (ids: string[]) => Promise<string | null>;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [ticked, setTicked] = useState<string[]>([...value]);
  const [saving, setSaving] = useState(false);
  /* What is on the list already but is no longer offered (the parent narrowed, or the department was
     archived) stays shown and ticked, so saving never drops it unseen. */
  const stray = value.filter((id) => !offered.some((one) => one.id === id));
  const unchanged = sameDepartments(ticked, value);

  const submit = async () => {
    setSaving(true);
    setProblem(null);
    try {
      setProblem(await onSave(ticked));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Departments for ${name}`}
      description="Choose the departments it is asked of. None chosen means every department."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={unchanged}
            onClick={() => void submit()}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        {problem && (
          <p role="alert" className="text-body-sm text-danger-text">
            {problem}
          </p>
        )}
        <Checkbox
          label={ALL_DEPARTMENTS}
          checked={ticked.length === 0}
          onChange={(event) => {
            if (event.target.checked) setTicked([]);
          }}
        />
        {offered.map((department) => (
          <Checkbox
            key={department.id}
            label={department.name}
            checked={ticked.includes(department.id)}
            onChange={(event) =>
              setTicked(
                event.target.checked
                  ? [...ticked, department.id]
                  : ticked.filter((id) => id !== department.id),
              )
            }
          />
        ))}
        {stray.map((id) => (
          <Checkbox
            key={id}
            label="A department that is not listed"
            checked={ticked.includes(id)}
            onChange={(event) =>
              setTicked(
                event.target.checked
                  ? [...ticked, id]
                  : ticked.filter((one) => one !== id),
              )
            }
          />
        ))}
      </div>
    </Modal>
  );
}
