"use client";

import { useState } from "react";
import { Button, Field, Input, Modal } from "@/components/ui";
import type { ScoreComponent, SectionBody } from "@/lib/api/performance";
import type { SectionSource } from "@/lib/performance/section-sources";
import { useOpenSession } from "@/lib/use-open-session";
import { CountsTowards } from "./counts-towards";

/**
 * **Add a section**: its name, and which part of the score its ratings feed.
 *
 * A dialog and not a name typed into the list, because a section made with only a name counts towards
 * nothing until somebody finds the menu that says otherwise, and its ratings are then recorded and left
 * out of the score without a word. Asking for the one thing that matters while the name is being chosen
 * is the whole point of it.
 *
 * ## It decides nothing
 *
 * Which names are free, how short a name may be and what a part is called are the server's; a refusal
 * comes back in its own sentence and stays under the name with what was typed. The parts offered are the
 * company's own (`CountsTowards`), and the suggestions are the parts no section feeds yet
 * (`suggestedSections`), named as the part is. A suggestion fills the form and sends nothing: it is a
 * place to start, and the person still presses **Add section**.
 *
 * ## A new form every time it opens
 *
 * What was typed for one opening and cancelled is never there for the next (`useOpenSession`), and a
 * closing dialog keeps what it shows while it animates away.
 */
export function AddSectionDialog({
  open,
  onClose,
  onAdd,
  suggestions,
}: {
  open: boolean;
  onClose: () => void;
  /** Creates it. Resolves `null` when it went in, and the server's sentence where it was refused. */
  onAdd: (body: SectionBody & { name: string }) => Promise<string | null>;
  suggestions: readonly SectionSource[];
}) {
  const session = useOpenSession(open);
  return (
    <AddSectionBody
      key={session}
      open={open}
      onClose={onClose}
      onAdd={onAdd}
      suggestions={suggestions}
    />
  );
}

function AddSectionBody({
  open,
  onClose,
  onAdd,
  suggestions,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (body: SectionBody & { name: string }) => Promise<string | null>;
  suggestions: readonly SectionSource[];
}) {
  const [name, setName] = useState("");
  const [component, setComponent] = useState<ScoreComponent | "">("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const typed = name.trim();
    if (typed.length < 2) {
      setProblem("Give the section a name.");
      return;
    }
    setSaving(true);
    setProblem(null);
    const refused = await onAdd({
      name: typed,
      ...(component !== "" ? { component } : {}),
    });
    setSaving(false);
    if (refused === null) onClose();
    else setProblem(refused);
  };

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      title="Add a section"
      description="A section groups questions on the review form. What it counts towards decides which part of the score its answers feed."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            onClick={() => void submit()}
          >
            Add section
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Field label="Name" {...(problem ? { error: problem } : {})}>
          <Input
            autoFocus
            value={name}
            placeholder="Behavioural competency"
            disabled={saving}
            onChange={(event) => {
              setName(event.target.value);
              setProblem(null);
            }}
          />
        </Field>
        <CountsTowards
          value={component}
          disabled={saving}
          onChange={setComponent}
        />
        {suggestions.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-meta text-muted">
              Start from a part of the score
            </span>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((one) => (
                <button
                  key={one.component}
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setName(one.label);
                    setComponent(one.component);
                    setProblem(null);
                  }}
                  className="rounded-full border border-line px-2.5 py-1 text-meta text-body hover:bg-canvas-soft disabled:opacity-50"
                >
                  {one.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
