"use client";

import { useState } from "react";
import { Button, Field, Input, Modal } from "@/components/ui";
import type { SectionBody } from "@/lib/api/performance";
import { useOpenSession } from "@/lib/use-open-session";

/**
 * **Add a section**: its name.
 *
 * A section is made with a name and nothing else. Its weight is set under Parts of the score, against the
 * section itself, and the one sentence here says so, because a new section starts outside the score and
 * its ratings are recorded and left out until it has a weight.
 *
 * ## It decides nothing
 *
 * Which names are free and how short a name may be are the server's; a refusal comes back in its own
 * sentence and stays under the name with what was typed.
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
}: {
  open: boolean;
  onClose: () => void;
  /** Creates it. Resolves `null` when it went in, and the server's sentence where it was refused. */
  onAdd: (body: SectionBody & { name: string }) => Promise<string | null>;
}) {
  const session = useOpenSession(open);
  return (
    <AddSectionBody key={session} open={open} onClose={onClose} onAdd={onAdd} />
  );
}

function AddSectionBody({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (body: SectionBody & { name: string }) => Promise<string | null>;
}) {
  const [name, setName] = useState("");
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
    const refused = await onAdd({ name: typed });
    setSaving(false);
    if (refused === null) onClose();
    else setProblem(refused);
  };

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      title="Add a section"
      description="It starts outside the score. Give it a weight under Parts of the score."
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
      </form>
    </Modal>
  );
}
